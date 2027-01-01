import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { Chess } from 'chess.js'
import { describe, expect, test } from 'vitest'
import { danger, ending, highlights, hint, slip, TIPS, type Search } from '../src/coach'
import { Aborted } from '../src/engine'
import { board, findLegal, legalMoves, outcome, play, toUci } from '../src/position'
import { nodeEngine, seeded } from './helpers'

/** What a phone manages. */
const PHONE = 200
const engine = nodeEngine(PHONE)
const search: Search = (p, o) => engine.search(p, o)
const list = (s: string) => s.split(' ').filter(Boolean)
const at = (moves: string, uci: string) => slip(search, { moves: list(moves) }, uci)

const LOYD = 'e2e3 a7a5 d1h5 a8a6 h5a5 h7h5 h2h4 a6h6 a5c7 f7f6 c7d7 e8f7 d7b7 d8d3 b7b8 d3h7 b8c8 f7g6'
const LEGAL = 'e2e4 e7e5 g1f3 d7d6 f1c4 c8g4 b1c3 g7g6'
const SCHOLAR = 'e2e4 e7e5 f1c4 b8c6 d1h5'

describe('slip', () => {
  test.each([
    ['mate in one', SCHOLAR, 'g8f6', 'That lets their queen give checkmate on f7.', 'h5f7'],
    ['mate in one, as White', 'f2f3 e7e5', 'g2g4', 'That lets their queen give checkmate on h4.', 'd8h4'],
    ['a queen for a pawn', 'e2e4 e7e5 d1h5 b8c6', 'h5e5', 'Your queen on e5 can be taken, and it only won a pawn.', 'c6e5'],
    ['a piece put where it can be taken', 'd2d4 d7d5', 'c1h6', 'Your bishop on h6 can be taken for free.', null],
    ['a piece left under attack', 'e2e4 g8f6 e4e5', 'a7a6', 'Your knight on f6 was under attack, and a pawn can still take it.', 'e5f6'],
    ['stalemate when winning', LOYD, 'c8e6', 'That’s stalemate: they have no legal move, so it’s a draw.', ''],
  ])('%s', async (_, moves, uci, text, reply) => {
    const s = await at(moves, uci)
    expect(s?.text).toBe(text)
    if (reply !== null) expect(s!.reply).toBe(reply)
    if (reply !== '') expect(findLegal(board({ moves: [...list(moves), uci] }), s!.reply)).toBeTruthy()
  })

  test.each([
    ['a sound queen sacrifice', LEGAL, 'f3e5'],
    ['a knight sacrifice for an attack', 'e2e4 e7e5 g1f3 b8c6 f1c4 g8f6 f3g5 d7d5 e4d5 f6d5', 'g5f7'],
    ['an even trade', 'e2e4 e7e5 g1f3 b8c6 f1b5 a7a6', 'b5c6'],
    ['a gambit pawn', 'e2e4 e7e5', 'f2f4'],
    ['a normal opening move', 'e2e4 e7e5 g1f3', 'b8c6'],
    ['another piece lost when already a queen down', 'e2e4 e7e5 g1f3 d8g5 f3g5 b8c6 d2d4', 'f8a3'],
    ['a knight given back when a queen up', 'e2e4 e7e5 g1f3 d8g5 f3g5 b8c6 d2d4 a7a6', 'g5h7'],
    ['giving checkmate', 'e2e4 e7e5 f1c4 b8c6 d1h5 g8f6', 'h5f7'],
    ['a repetition when level', 'g1f3 g8f6 f3g1 f6g8 g1f3 g8f6 f3g1', 'f6g8'],
  ])('stays quiet about %s', async (_, moves, uci) => expect(await at(moves, uci)).toBeNull())

  test('lets an aborted search through', async () => {
    const aborted: Search = async () => { throw new Aborted() }
    const pos = { moves: list(SCHOLAR) }
    await expect(slip(aborted, pos, 'g8f6')).rejects.toBeInstanceOf(Aborted)
    await expect(hint(aborted, pos)).rejects.toBeInstanceOf(Aborted)
    await expect(highlights(aborted, [...list('f2f3 e7e5 g2g4'), 'd8h4'], 'w')).rejects.toBeInstanceOf(Aborted)
  })
})

describe('hint', () => {
  test.each([
    ['checkmate', `${SCHOLAR} g8f6`, 'h5f7', 'Your queen can give checkmate.'],
    ['a free piece', 'e2e4 e7e5 g1f3 d8g5', 'f3g5', 'Your knight can take a queen for free.'],
    ['the only move', 'f2f3 e7e5 h2h3 d8h4', 'g2g3', 'This is the only move you have.'],
  ])('%s', async (_, moves, uci, why) =>
    expect(await hint(search, { moves: list(moves) })).toEqual({ uci, why }))
  test('saves an attacked piece', async () =>
    expect((await hint(search, { moves: list('e2e4 g8f6 e4e5') })).why).toBe('Your knight is under attack, and it has somewhere safer to go.'))
})

describe('danger', () => {
  const rings = (fen: string, side: 'w' | 'b') => danger(new Chess(fen), side).sort()
  test.each([
    ['nothing at the start', 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'w', []],
    ['a loose piece', '4k3/8/8/3r4/8/3N4/8/4K3 w - - 0 1', 'w', ['d3']],
    ['a protected piece', '4k3/8/8/3r4/8/3N4/2P5/4K3 w - - 0 1', 'w', []],
    ['a protected queen attacked by a rook', '4k3/8/8/3r4/8/3Q4/2P5/4K3 b - - 0 1', 'w', ['d3']],
    ['an attacker pinned to its king', '4k3/8/8/4b3/8/2N5/8/4R1K1 w - - 0 1', 'w', []],
    ['a defender pinned to its king', '4r1k1/8/8/8/3r4/5N2/4B3/3RK3 b - - 0 1', 'b', ['d4']],
    ['a pawn free to take', '4k3/8/8/3r4/8/3P4/8/4K3 w - - 0 1', 'w', ['d3']],
    ['two attackers, one defender', '4k3/3r4/8/5b2/8/3N4/2P5/4K3 w - - 0 1', 'w', ['d3']],
    ['a piece that only the king guards, attacked twice', '4k3/8/8/8/8/1b6/2n5/1N1K4 b - - 0 1', 'b', []],
    ['a loose piece while in check', '4k3/8/8/b2r4/8/3N4/8/4K3 w - - 0 1', 'w', ['d3']],
  ] as const)('%s', (_, fen, side, want) => expect(rings(fen, side)).toEqual(want))
})

describe('ending', () => {
  const end = (moves: string, me: 'w' | 'b') => ending(board({ moves: list(moves) }), me)
  test('checkmate, from both sides', () => {
    const mate = `${SCHOLAR} g8f6 h5f7`
    expect(end(mate, 'w')).toBe('Your queen on f7 attacks their king, and there’s no way to save it.')
    expect(end(mate, 'b')).toBe('Their queen on f7 attacks your king, and there’s no way to save it.')
  })
  test('draws', () => {
    expect(end(`${LOYD} c8e6`, 'w')).toMatch(/so it’s a draw\. That win got away\./)
    expect(end(`${LOYD} c8e6`, 'b')).toMatch(/so it’s a draw\. A lucky escape\./)
    expect(end('g1f3 g8f6 f3g1 f6g8 g1f3 g8f6 f3g1 f6g8', 'w')).toMatch(/three times/)
    expect(ending(new Chess('8/8/4k3/8/8/3NK3/8/8 w - - 0 1'), 'w')).toMatch(/enough pieces/)
    expect(ending(new Chess('8/8/4k3/8/8/3RK3/8/8 w - - 100 90'), 'w')).toMatch(/Fifty moves/)
    expect(end('e2e4', 'w')).toBe('')
  })
})

describe('highlights', () => {
  const check = (moves: string[], hs: Awaited<ReturnType<typeof highlights>>) => {
    expect(hs.length).toBeLessThanOrEqual(3)
    for (const h of hs) { expect(h.ply).toBeGreaterThanOrEqual(0); expect(h.ply).toBeLessThanOrEqual(moves.length); expect(h.text).toMatch(/^[A-Z].*\.$/) }
  }
  test('a win, a loss and a win that got away', async () => {
    const mate = list(`${SCHOLAR} g8f6 h5f7`)
    const won = await highlights(search, mate, 'w')
    check(mate, won)
    expect(won[0]).toEqual({ title: 'Your best moment', text: 'Your queen gave checkmate on f7.', ply: 7 })
    const lost = await highlights(search, mate, 'b')
    check(mate, lost)
    expect(lost[0]).toMatchObject({ title: 'The turning point', text: 'Your knight went to f6. That lets their queen give checkmate on f7.', ply: 6 })
    expect(lost[1]).toMatchObject({ title: 'Next time', ply: 5 })
    const drawn = list(`${LOYD} c8e6`), got = await highlights(search, drawn, 'w')
    check(drawn, got)
    expect(got.at(-1)).toMatchObject({ title: 'Next time', ply: 18 })
  })
  test('stays within its budget in a long game', async () => {
    let ms = 0
    const count: Search = (p, o) => { ms += o.ms; return search(p, o) }
    const shuffle = list('g1f3 g8f6 f3g1 f6g8')
    const moves = list('e2e4 e7e5 b1c3 b8c6')
    // A long game with a pawn move now and then, so that it isn't a draw too soon.
    for (const p of ['a2a3 a7a6', 'h2h3 h7h6', 'd2d3 d7d6', 'b2b3 b7b6', 'g2g3 g7g6']) moves.push(...shuffle, ...list(p))
    moves.push(...shuffle, ...shuffle)
    expect(board({ moves }).isThreefoldRepetition()).toBe(true)
    await highlights(count, moves, 'w')
    expect(ms).toBeLessThan(2600)
  })
})

test('every piece has a tip that fits', () => {
  for (const t of Object.values(TIPS)) { expect(t).toMatch(/^[A-Z].*\.$/); expect(t.length).toBeLessThanOrEqual(70) }
})

/** Set COACH_BULK to a folder to run the coach over person-like games and read what it says. */
const OUT = process.env.COACH_BULK
describe.runIf(OUT)('bulk', () => {
  const suite: string[] = existsSync('arena/suite.json') ? JSON.parse(readFileSync('arena/suite.json', 'utf8')) : []
  const games = suite.map(list)
  const prefixes = [...new Set(games.flatMap((g) => g.map((_, i) => g.slice(0, i + 1).join(' '))))].map(list)

  /** Whole games between two very careless players. */
  const careless = async () => {
    const rng = seeded(7), out: string[][] = []
    for (let n = 0; n < 12; n++) {
      const c = new Chess(), moves: string[] = []
      while (!outcome(c) && moves.length < 400) {
        const { lines } = await search({ moves }, { ms: 30, multipv: 8 })
        // Mostly sensible, sometimes careless.
        const pick = rng() < 0.12 || !lines.length ? toUci(legalMoves(c)[Math.floor(rng() * legalMoves(c).length)]) : lines[Math.floor(rng() ** 2 * lines.length)].uci
        play(c, pick); moves.push(pick)
      }      out.push(moves)
    }
    return out
  }

  test('what slip leaves out', async () => {
    const deep = nodeEngine(PHONE), rows: string[] = []
    const noobs = (await careless()).map((g) => g.slice(0, 80))
    for (const [name, all] of [['suite', games], ['careless', noobs]] as const) {
      const seen = new Map<string, number>()
      const value = async (moves: string[]) => {
        const k = moves.join(' ')
        if (!seen.has(k)) seen.set(k, (await deep.search({ moves }, { ms: 500 })).lines[0]?.score ?? 0)
        return seen.get(k)!
      }
      let big = 0, hit = 0, total = 0
      const done = new Set<string>()
      for (const g of all) for (let i = 0; i < g.length; i++) {
        const moves = g.slice(0, i), key = [...moves, g[i]].join(' ')
        if (done.has(key)) continue
        done.add(key)
        total++
        const c = board({ moves }), fen = c.fen(), b = await value(moves), san = play(c, g[i]).san
        if (outcome(c)) continue
        const a = -(await value([...moves, g[i]])), lost = b - a >= 250 && b > -600 && a < 600
        const s = await slip(search, { moves }, g[i])
        if (lost) { big++; if (s) hit++ }
        if (lost || s) rows.push(`${name} ${s ? (lost ? 'HIT ' : 'ODD ') : 'MISS'} ${fen} | ${san} | ${b} to ${a} | ${s ? `${s.reply} ${s.text}` : (await deep.search({ moves: [...moves, g[i]] }, { ms: 500 })).lines[0]?.pv.slice(0, 6).join(' ')}`)
      }
      rows.push(`${name}: ${total} moves, ${big} cost 250 or more, slip caught ${hit}`)
    }
    writeFileSync(`${OUT}/misses.txt`, rows.join('\n') + '\n')
  }, 3_600_000)

  test('slips', async () => {
    const deep = nodeEngine(PHONE), rows: string[] = []
    const ends = new Set(suite)
    let fired = 0
    for (const g of prefixes) {
      const before = { moves: g.slice(0, -1) }, uci = g.at(-1)!
      const s = await slip(search, before, uci)
      if (!s) continue
      fired++
      const c = board(before), fen = c.fen()
      const b = (await deep.search(before, { ms: 3000 })).lines[0]
      const san = play(c, uci).san
      const l = s.reply ? (await deep.search({ moves: [...before.moves, uci] }, { ms: 3000 })).lines[0] : undefined
      const r = s.reply ? (await deep.search({ moves: [...before.moves, uci] }, { ms: 3000, only: [s.reply] })).lines[0] : undefined
      if (s.reply) expect(findLegal(c, s.reply), s.reply).toBeTruthy()
      expect(s.text.length, s.text).toBeLessThanOrEqual(70)
      expect(s.text).not.toMatch(/['—]/)
      rows.push(`${ends.has(g.join(' ')) ? '*' : ' '} ${fen} | ${san} | best ${b.uci} ${b.score} | after ${l && -l.score} reply ${s.reply} ${r && -r.score} pv ${r?.pv.slice(0, 7).join(' ')} | ${s.text}`)
    }
    writeFileSync(`${OUT}/slips.txt`, `${fired} of ${prefixes.length}\n${rows.join('\n')}\n`)
  }, 3_600_000)

  test('hints', async () => {
    const rows: string[] = []
    for (const moves of games) {
      const h = await hint(search, { moves }), c = board({ moves })
      expect(findLegal(c, h.uci), h.uci).toBeTruthy()
      expect(h.why.length, h.why).toBeLessThanOrEqual(70)
      expect(h.why).not.toMatch(/['—]|\b[a-h][1-8]\b/)
      const s = await slip(search, { moves }, h.uci), d = danger(c, c.turn())
      rows.push(`${c.fen()} | ${findLegal(c, h.uci)!.san} | ${h.why} | danger ${d} / ${danger(c, c.turn() === 'w' ? 'b' : 'w')} ${s ? `SLIP ${s.text}` : ''}`)
    }
    writeFileSync(`${OUT}/hints.txt`, rows.join('\n') + '\n')
  }, 3_600_000)

  test('danger is fast and agrees with real captures', () => {
    let worst = 0, total = 0
    for (const moves of prefixes) {
      const c = board({ moves }), fen = c.fen()
      for (const side of ['w', 'b'] as const) {
        const t = performance.now(), d = danger(c, side)
        const ms = performance.now() - t
        worst = Math.max(worst, ms); total += ms
        // For the side not to move, each ring must be a legal capture right now.
        if (c.turn() !== side) for (const sq of d) expect(legalMoves(c).some((m) => m.to === sq && m.captured), `${fen} ${sq}`).toBe(true)
      }
      expect(c.fen()).toBe(fen)
    }
    writeFileSync(`${OUT}/danger.txt`, `worst ${worst.toFixed(2)} ms, mean ${(total / prefixes.length / 2).toFixed(3)} ms\n`)
  }, 600_000)

  test('highlights of whole games', async () => {
    const rows: string[] = []
    for (const moves of await careless()) {
      const c = board({ moves })

      if (!outcome(c)) continue
      for (const me of ['w', 'b'] as const) {
        let ms = 0
        const hs = await highlights((p, o) => { ms += o.ms; return search(p, o) }, moves, me)
        rows.push(`## ${me} ${outcome(c)!.text}, ${moves.length} plies, ${Math.round(ms)} ms | ${ending(c, me)}`, ...hs.map((h) =>
          `${h.ply} ${board({ moves: moves.slice(0, h.ply) }).fen()} after ${moves[h.ply - 1]} next ${moves[h.ply]} | ${h.title}: ${h.text}`))
      }
    }
    writeFileSync(`${OUT}/highlights.txt`, rows.join('\n') + '\n')
  }, 3_600_000)
})
