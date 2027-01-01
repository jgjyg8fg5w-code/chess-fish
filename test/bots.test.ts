import { expect, test } from 'vitest'
import { botById, BOTS, weaken } from '../src/bots'
import { board, findLegal } from '../src/position'
import { ctx, nodeEngine, seeded } from './helpers'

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

test('games open in different ways', async () => {
  const e = nodeEngine(), rng = seeded(5)
  const seen = new Set<string>()
  for (let i = 0; i < 12; i++) seen.add((await botById('berserk')!.choose(ctx(e, '', { rng }))).uci)
  expect(seen.size).toBeGreaterThanOrEqual(3)
})

const lines = [100, 60, 20, -400].map((score, i) => ({ uci: 'm' + i, score, glance: score, pv: [] }))
const raw = async () => ({ best: 'm0', lines, depth: 9 })

test('lower levels misjudge more, and never touch a full-strength search', async () => {
  const misses = async (level: number) => {
    let n = 0
    for (let i = 0; i < 300; i++) if ((await weaken(raw, level, 'w', i)({ moves: [] }, { ms: 1, multipv: 250 })).lines[0].uci !== 'm0') n++
    return n
  }
  const [tiny, gentle, club] = [await misses(0), await misses(1), await misses(2)]
  expect(tiny).toBeGreaterThan(gentle)
  expect(gentle).toBeGreaterThan(club)
  expect(club).toBeGreaterThan(20)
  expect(weaken(raw, 3, 'w', 1)).toBe(raw)
})

test('a weakened bot misjudges a move the same way twice, and sees replies clearly', async () => {
  const s = weaken(raw, 0, 'w', 3)
  const own = () => s({ moves: [] }, { ms: 1, multipv: 250 })
  expect(await own()).toEqual(await own())
  expect((await s({ moves: ['e2e4'] }, { ms: 1, multipv: 250 })).lines).toBe(lines)
})
