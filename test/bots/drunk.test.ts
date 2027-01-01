import { expect, test } from 'vitest'
import { drunk } from '../../src/bots/drunk'
import { ALL_MOVES } from '../../src/engine'
import { ctx, nodeEngine } from '../helpers'

const ITALIAN = 'e2e4 e7e5 g1f3 b8c6 f1c4 g8f6'

test('Drunk Fish gets worse as the game goes on', async () => {
  const { lines } = await nodeEngine().search({ moves: ITALIAN.split(' ') }, { ms: 500, multipv: ALL_MOVES })
  const loss = async (plies: number) => {
    let sum = 0
    for (let i = 0; i < 40; i++) {
      const c = ctx(null as never, Array(plies).fill('e2e4'), { search: async () => ({ best: lines[0].uci, lines, depth: 9 }), rng: () => (i + 0.5) / 40 })
      const { uci } = await drunk.choose(c)
      sum += lines[0].score - lines.find((l) => l.uci === uci)!.score
    }
    return sum / 40
  }
  const [early, late] = [await loss(4), await loss(70)]
  expect(early).toBeLessThan(30)
  expect(late).toBeGreaterThan(early + 100)
})
