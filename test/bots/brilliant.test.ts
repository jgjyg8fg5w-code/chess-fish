import { expect, test } from 'vitest'
import { brilliant } from '../../src/bots/brilliant'
import type { Bot } from '../../src/bots/types'
import { ALL_MOVES } from '../../src/engine'
import { board, sacrifice } from '../../src/position'
import { ctx, nodeEngine } from '../helpers'

const choose = (bot: Bot, moves: string, over = {}) => bot.choose(ctx(nodeEngine(), moves, over))
const ITALIAN = 'e2e4 e7e5 g1f3 b8c6 f1c4 g8f6'

test('Brilliant Fish sacrifices when it is sound', async () => {
  // Legal's mate pattern: Nxe5 leaves the queen hanging and wins.
  const moves = 'e2e4 e7e5 g1f3 d7d6 f1c4 c8g4 b1c3 g7g6'
  const { uci } = await choose(brilliant, moves)
  expect(uci).toBe('f3e5')
  expect(sacrifice(board({ moves: moves.split(' ') }).fen(), uci)).toBeGreaterThan(2)
})

test('Brilliant Fish does not simply blunder', async () => {
  const e = nodeEngine()
  const { uci } = await brilliant.choose(ctx(e, ITALIAN))
  const { lines } = await e.search({ moves: ITALIAN.split(' ') }, { ms: 1000, multipv: ALL_MOVES })
  expect(lines[0].score - lines.find((l) => l.uci === uci)!.score).toBeLessThan(230)
})
