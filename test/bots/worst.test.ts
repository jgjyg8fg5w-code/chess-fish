import { expect, test } from 'vitest'
import { worst } from '../../src/bots/worst'
import { stockfish } from '../../src/bots/stockfish'
import type { Bot } from '../../src/bots/types'
import { ctx, nodeEngine } from '../helpers'

const choose = (bot: Bot, moves: string, over = {}) => bot.choose(ctx(nodeEngine(), moves, over))

test('Worstfish walks into mate; others refuse', async () => {
  const moves = 'f2f3 e7e5'
  expect((await choose(worst, moves)).uci).toBe('g2g4')
  expect((await choose(stockfish, moves)).uci).not.toBe('g2g4')
})
