import { expect, test } from 'vitest'
import { ALL_MOVES } from '../src/engine'
import { botById, BOTS, mirrored, trapValue, weaken } from '../src/bots'
import { board, findLegal, play, sacrifice } from '../src/position'
import { ctx, nodeEngine, seeded } from './helpers'

const choose = async (id: string, moves: string, over = {}) => (await botById(id)!.choose(ctx(nodeEngine(), moves, over)))
const ITALIAN = 'e2e4 e7e5 g1f3 b8c6 f1c4 g8f6'

test('there are 12 distinct bots and each plays a legal move', async () => {
  expect(new Set(BOTS.map((b) => b.id)).size).toBe(12)
  const e = nodeEngine()
  for (const b of BOTS) {
    const { uci, note } = await b.choose(ctx(e, ITALIAN))
    expect(findLegal(board({ moves: ITALIAN.split(' ') }), uci), b.id).toBeTruthy()
    expect(note).toBeTruthy()
  }
})

test('Brilliant Fish sacrifices when it is sound', async () => {
  // Legal's mate pattern: Nxe5 leaves the queen hanging and wins.
  const moves = 'e2e4 e7e5 g1f3 d7d6 f1c4 c8g4 b1c3 g7g6'
  const { uci } = await choose('brilliant', moves)
  expect(uci).toBe('f3e5')
  expect(sacrifice(board({ moves: moves.split(' ') }).fen(), uci)).toBeGreaterThan(2)
})

test('Brilliant Fish does not simply blunder', async () => {
  const e = nodeEngine()
  const { uci } = await botById('brilliant')!.choose(ctx(e, ITALIAN))
  const { lines } = await e.search({ moves: ITALIAN.split(' ') }, { ms: 1000, multipv: ALL_MOVES })
  expect(lines[0].score - lines.find((l) => l.uci === uci)!.score).toBeLessThan(230)
})

test('trapValue rewards replies that look good and lose', () => {
  const l = (score: number, glance: number) => ({ uci: 'a1a2', score, glance, pv: [] })
  expect(trapValue([l(0, 0), l(-500, 100)])).toBeGreaterThan(300)
  expect(trapValue([l(0, 100), l(-500, -500)])).toBeLessThan(5)
})

test('Premove Fish commits before the reply and obeys the commitment', async () => {
  const e = nodeEngine(), bot = botById('premove')!, mem: { lock?: { key: string; uci: string | null } } = {}
  await bot.prepare!(ctx(e, 'e2e4 e7e5 g1f3', { mem }))
  const locked = mem.lock!.uci!
  // A reply nobody would predict: if the premove is still legal, it must be played.
  const moves = 'e2e4 e7e5 g1f3 a7a5'
  const c = await bot.choose(ctx(e, moves, { mem }))
  expect(findLegal(board({ moves: moves.split(' ') }), locked)).toBeTruthy()
  expect(c).toEqual({ uci: locked, note: 'Premoved' })
})

test('Premove Fish cancels an illegal premove, and ignores one from an undone line', async () => {
  const e = nodeEngine(), bot = botById('premove')!
  const illegal = await bot.choose(ctx(e, 'e2e4 e7e5', { mem: { lock: { key: 'e2e4', uci: 'a1a5' } } }))
  expect(illegal.note).toContain('cancelled')
  const stale = await bot.choose(ctx(e, 'd2d4 d7d5', { mem: { lock: { key: 'e2e4', uci: 'a2a3' } } }))
  expect(stale.note).not.toBe('Premoved')
})

test('Worstfish walks into mate; others refuse', async () => {
  const moves = 'f2f3 e7e5'
  expect((await choose('worst', moves)).uci).toBe('g2g4')
  expect((await choose('stockfish', moves)).uci).not.toBe('g2g4')
})

test('Pacifist declines a free queen and a mate', async () => {
  const c = board({ moves: 'e2e4 d7d5 e4d5 d8d5'.split(' ') })
  const m = play(c, (await choose('pacifist', 'e2e4 d7d5 e4d5 d8d5')).uci)
  expect(m.captured).toBeUndefined()
  expect((await choose('pacifist', 'f2f3 e7e5 g2g4')).uci).not.toBe('d8h4')
})

test('Greedy Fish takes the biggest piece', async () => {
  // Nc3 can take the queen on d5.
  expect((await choose('greedy', 'e2e4 d7d5 e4d5 d8d5 b1c3 a7a6')).uci).toBe('c3d5')
})

test('Mirror Fish copies, then copes', async () => {
  expect(mirrored('e2e4')).toBe('e7e5')
  expect(await choose('mirror', 'g1f3')).toEqual({ uci: 'g8f6', note: 'Same to you' })
  expect((await choose('mirror', 'e2e4 e7e5 f1c4 f8c5 c4f7')).note).toContain('copy')
})

test('Berserker gives check or closes in; Drawfish stays near level', async () => {
  const e = nodeEngine()
  const { uci } = await botById('draw')!.choose(ctx(e, ITALIAN))
  const { lines } = await e.search({ moves: ITALIAN.split(' ') }, { ms: 700, multipv: ALL_MOVES })
  expect(Math.abs(lines.find((l) => l.uci === uci)!.score)).toBeLessThan(45)
  expect((await choose('berserk', ITALIAN)).note).toMatch(/Check|Closing/)
})

test('Drunk Fish gets worse as the game goes on', async () => {
  const { lines } = await nodeEngine().search({ moves: ITALIAN.split(' ') }, { ms: 500, multipv: ALL_MOVES })
  const loss = async (plies: number) => {
    let sum = 0
    for (let i = 0; i < 40; i++) {
      const c = ctx(null as never, Array(plies).fill('e2e4'), { search: async () => ({ best: lines[0].uci, lines, depth: 9 }), rng: () => (i + 0.5) / 40 })
      const { uci } = await botById('drunk')!.choose(c)
      sum += lines[0].score - lines.find((l) => l.uci === uci)!.score
    }
    return sum / 40
  }
  const [early, late] = [await loss(4), await loss(70)]
  expect(early).toBeLessThan(30)
  expect(late).toBeGreaterThan(early + 100)
})

test('games open in different ways', async () => {
  const e = nodeEngine(), rng = seeded(5)
  const seen = new Set<string>()
  for (let i = 0; i < 12; i++) seen.add((await botById('berserk')!.choose(ctx(e, '', { rng }))).uci)
  expect(seen.size).toBeGreaterThanOrEqual(3)
})

test('Tricky Fish keeps quiet about its traps', async () => {
  const c = await choose('tricky', ITALIAN)
  expect(c.tell).toBeTruthy()
  expect(c.tell).not.toMatch(/trap/i)
})

test('lower levels misjudge more, and never touch a full-strength search', async () => {
  const lines = [100, 60, 20, -400].map((score, i) => ({ uci: 'm' + i, score, glance: score, pv: [] }))
  const raw = async () => ({ best: 'm0', lines, depth: 9 })
  const misses = async (level: number) => {
    const s = weaken(raw, level, seeded(9))
    let n = 0
    for (let i = 0; i < 200; i++) if ((await s({ moves: [] }, { ms: 1, multipv: 250 })).lines[0].uci !== 'm0') n++
    return n
  }
  const [gentle, club] = [await misses(0), await misses(1)]
  expect(gentle).toBeGreaterThan(club)
  expect(club).toBeGreaterThan(20)
  expect(weaken(raw, 2, seeded())).toBe(raw)
})
