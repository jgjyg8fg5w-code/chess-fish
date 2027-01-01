import { expect, test } from 'vitest'
import { greedy } from '../../src/bots/greedy'
import type { Bot } from '../../src/bots/types'
import { ctx, nodeEngine } from '../helpers'

const choose = (bot: Bot, moves: string, over = {}) => bot.choose(ctx(nodeEngine(), moves, over))

test('Greedy Fish takes the biggest piece', async () => {
  // Nc3 can take the queen on d5.
  expect((await choose(greedy, 'e2e4 d7d5 e4d5 d8d5 b1c3 a7a6')).uci).toBe('c3d5')
})
