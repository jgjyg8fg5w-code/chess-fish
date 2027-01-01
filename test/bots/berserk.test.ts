import { expect, test } from 'vitest'
import { berserk } from '../../src/bots/berserk'
import type { Bot } from '../../src/bots/types'
import { ctx, nodeEngine } from '../helpers'

const choose = (bot: Bot, moves: string, over = {}) => bot.choose(ctx(nodeEngine(), moves, over))
const ITALIAN = 'e2e4 e7e5 g1f3 b8c6 f1c4 g8f6'

test('Berserker gives check or closes in', async () => {
  expect((await choose(berserk, ITALIAN)).note).toMatch(/Check|Closing/)
})
