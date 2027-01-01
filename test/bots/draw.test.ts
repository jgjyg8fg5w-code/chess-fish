import { expect, test } from 'vitest'
import { draw } from '../../src/bots/draw'
import { ALL_MOVES } from '../../src/engine'
import { ctx, nodeEngine } from '../helpers'

const ITALIAN = 'e2e4 e7e5 g1f3 b8c6 f1c4 g8f6'

test('Drawfish stays near level', async () => {
  const e = nodeEngine()
  const { uci } = await draw.choose(ctx(e, ITALIAN))
  const { lines } = await e.search({ moves: ITALIAN.split(' ') }, { ms: 700, multipv: ALL_MOVES })
  expect(Math.abs(lines.find((l) => l.uci === uci)!.score)).toBeLessThan(45)
})
