import { describe, expect, test, vi } from 'vitest'
import type { Slip } from '../src/coach'
import { Game, type Extras, type Player, type Saved } from '../src/game'
import { board, findLegal } from '../src/position'
import { nodeEngine, policy, seeded } from './helpers'

const p = (bot: string | null): Player => ({ bot, strength: 20, rating: 1500, level: 3 })
const make = (w: string | null, b: string | null, moves = '') =>
  new Game({ w: p(w), b: p(b) }, nodeEngine(), policy, moves.split(' ').filter(Boolean), seeded(), async () => {})
const until = (f: () => boolean) => vi.waitFor(() => { if (!f()) throw new Error('not yet') }, { timeout: 15000, interval: 10 })

test('the bot answers a human move', async () => {
  const g = make(null, 'stockfish')
  void g.run()
  expect(g.move('e2e5')).toBe(false)
  expect(g.move('e2e4')).toBe(true)
  await until(() => g.pos.moves.length === 2 && g.humanToMove)
  expect(g.error).toBe('')
})

test('undo while the bot is thinking drops its move', async () => {
  const g = make(null, 'brilliant')
  void g.run()
  g.move('e2e4')
  await until(() => g.thinking)
  g.undo()
  await new Promise((r) => setTimeout(r, 800))
  expect(g.pos.moves).toEqual([])
  expect(g.thinking).toBe(false)
})

test('undo after the reply returns to your own turn', async () => {
  const g = make(null, 'mirror')
  void g.run()
  g.move('e2e4')
  await until(() => g.pos.moves.length === 2)
  g.undo()
  expect(g.pos.moves).toEqual([])
})

test('a fast human reply does not leak into the premove', async () => {
  const g = make(null, 'premove', 'e2e4 e7e5')
  void g.run()
  g.move('a2a4') // played at once, while the premove is still being chosen
  await until(() => g.pos.moves.length === 4)
  expect(g.notes.b).toMatch(/Premove/)
})

test('pausing stops a watched game and it resumes', async () => {
  const g = make('greedy', 'mirror')
  void g.run()
  await until(() => g.pos.moves.length >= 4)
  g.setPaused(true)
  const n = g.pos.moves.length
  await new Promise((r) => setTimeout(r, 500))
  expect(g.pos.moves.length).toBe(n)
  g.setPaused(false)
  await until(() => g.pos.moves.length > n)
})

test('evaluation is from White’s side, and a finished game resumes as finished', async () => {
  const g = make(null, 'stockfish', 'f2f3 e7e5 g2g4 d8h4')
  g.setEval(true)
  expect(g.result?.score).toBe('0-1')
  expect(g.evals[4]).toBeLessThan(-29000)
  expect(g.pgn(new Date(2027, 0, 1))).toMatch(/\[Date "2027.01.01"\][\s\S]*Qh4# 0-1/)
})

const SLIP: Slip = { text: 'That leaves your queen free to take.', reply: 'b8c6' }
type Check = NonNullable<Extras['slip']>
const helped = (b: string, moves: string, slip: Check, log?: string[], saved?: Partial<Saved>) => new Game({ w: p(null), b: p(b) }, nodeEngine(60, log), policy,
  moves.split(' ').filter(Boolean), seeded(), async () => {}, { slip, saved })
const later = (ms: number) => new Promise((r) => setTimeout(r, ms))
/** Objects to the queen going to h5, and nothing else. */
const queenH5: Check = async (_s, _b, uci) => (uci === 'd1h5' ? SLIP : null)

describe('a slip', () => {
  test('holds the bot until it is kept, and is only mentioned once', async () => {
    const seen: [string[], string][] = []
    const g = helped('mirror', 'e2e4 e7e5', async (s, b, uci) => { seen.push([b.moves, uci]); return queenH5(s, b, uci) })
    void g.run()
    g.move('d1h5')
    await until(() => !!g.slip)
    expect(seen).toEqual([[['e2e4', 'e7e5'], 'd1h5']])
    expect(g.thinking).toBe(false)
    expect(g.humanToMove).toBe(false)
    g.setPaused(true); g.setPaused(false); void g.run()
    await later(300)
    expect(g.pos.moves.length).toBe(3)
    g.keep(); g.keep(); g.takeBack()
    await until(() => g.humanToMove)
    expect(g.pos.moves.slice(0, 3)).toEqual(['e2e4', 'e7e5', 'd1h5'])
    expect(g.pos.moves.length).toBe(4)
    expect(seen.length).toBe(1)
    expect(g.helped).toBe(false)
  })

  test('taken back twice in a hurry only goes back one move', async () => {
    const g = helped('mirror', 'e2e4 e7e5', queenH5)
    void g.run()
    g.move('d1h5')
    await until(() => !!g.slip)
    g.takeBack(); g.takeBack(); g.keep()
    expect(g.pos.moves).toEqual(['e2e4', 'e7e5'])
    expect(g.slip).toBe(null)
    expect(g.helped).toBe(true)
    expect(g.move('g1f3')).toBe(true)
    await until(() => g.pos.moves.length === 4)
  })

  test('undo works during the check and while the bot is held', async () => {
    let checks = 0
    const g = helped('mirror', 'e2e4 e7e5', async () => { checks++; await later(200); return SLIP })
    void g.run()
    g.move('d1h5')
    await until(() => checks === 1)
    g.undo()
    await later(400)
    expect(g.slip).toBe(null)
    expect(g.pos.moves.length).toBe(2)
    g.move('d1h5')
    await until(() => !!g.slip)
    g.undo()
    expect(g.pos.moves.length).toBe(2)
    expect(g.slip).toBe(null)
  })

  test('a check that fails or hangs never blocks the game', async () => {
    for (const bad of [async () => { throw new Error('no') }, () => { throw new Error('no') }, () => new Promise<null>(() => {})] as Check[]) {
      const g = helped('mirror', '', bad)
      void g.run()
      g.move('e2e4')
      await until(() => g.pos.moves.length === 2 && g.humanToMove)
      expect(g.error).toBe('')
    }
  })

  test('leaving during the check or the hold stops it, and a resumed game asks again', async () => {
    const g = helped('mirror', 'e2e4 e7e5', queenH5)
    void g.run()
    g.move('d1h5')
    await until(() => !!g.slip)
    const { moves, helped: h } = JSON.parse(JSON.stringify(g.saved)) as Saved
    g.stop()
    expect(moves.length).toBe(3)
    const back = helped('mirror', moves.join(' '), queenH5, undefined, { helped: h })
    void back.run()
    await until(() => !!back.slip)
    back.takeBack()
    expect(back.pos.moves).toEqual(['e2e4', 'e7e5'])
  })

  test('a draw by accident can be taken back, or kept', async () => {
    // White takes the last pawn and leaves Black with no move.
    const moves = 'e2e3 a7a5 d1h5 a8a6 h5a5 h7h5 h2h4 a6h6 a5c7 f7f6 c7d7 e8f7 d7b7 d8d3 b7b8 d3h7 b8c8 f7g6'
    const g = helped('mirror', moves, async (_s, _b, uci) => (uci === 'c8e6' ? { text: 'Stalemate', reply: '' } : null))
    void g.run()
    let results = 0
    g.onChange = () => { if (g.result) results++ }
    g.move('c8e6')
    await until(() => !!g.slip)
    expect(g.result).toBe(null)
    g.takeBack()
    expect(g.humanToMove).toBe(true)
    g.move('c8e6')
    await until(() => !!g.slip)
    expect(results).toBe(0)
    g.keep()
    await until(() => !!g.result)
    expect(g.result!.text).toBe('Draw by stalemate')
  })

  test('Premove Fish keeps its commitment through a take-back, a different move and a reload', async () => {
    const log: string[] = []
    const g = helped('premove', 'e2e4 e7e5', queenH5, log)
    const before = 'position startpos moves e2e4 e7e5'
    void g.run()
    await until(() => !!g.saved.lock)
    const lock = structuredClone(g.saved.lock!)
    expect(lock.key).toBe(before.slice(24))
    const searches = () => log.filter((l) => l.startsWith(before)).length
    const n = searches()
    g.move('d1h5')
    await until(() => !!g.slip)
    expect(g.saved.lock).toEqual(lock)

    const resumed = helped('premove', g.pos.moves.join(' '), queenH5, undefined, JSON.parse(JSON.stringify(g.saved)))
    void resumed.run()
    await until(() => !!resumed.slip)
    expect(resumed.saved.lock).toEqual(lock)

    g.takeBack()
    await later(300)
    expect(g.notes.b).toBe('Premove locked in')
    expect(g.saved.lock).toEqual(lock)
    expect(searches()).toBe(n)
    g.move('a2a3')
    await until(() => g.pos.moves.length === 4)
    if (findLegal(board({ moves: ['e2e4', 'e7e5', 'a2a3'] }), lock.uci!)) expect(g.pos.moves[3]).toBe(lock.uci)
  })
})

test('a question to the coach is dropped when the game moves on', async () => {
  const g = make(null, 'mirror')
  void g.run()
  const stale = g.ask(async () => { await later(100); return 1 })
  g.move('e2e4')
  expect(await stale).toBe(null)
  await until(() => g.humanToMove)
  expect(await g.ask((s) => s(g.pos, { ms: 20 }).then((r) => r.best.length))).toBeGreaterThan(3)
  expect(await g.ask(async () => { throw new Error('no') })).toBe(null)
})

test('the end is announced once, when the engine is free for a look back', async () => {
  const g = make(null, 'mirror', 'f2f3 e7e5 g2g4 d8h4')
  let ends = 0
  g.onEnd = () => ends++
  await g.run()
  expect(ends).toBe(1)
  expect(await g.ask(async () => 'fine')).toBe('fine')
})
