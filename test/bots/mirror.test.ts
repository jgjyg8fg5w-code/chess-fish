import { expect, test } from 'vitest'
import { mirror, mirrored } from '../../src/bots/mirror'
import type { Bot } from '../../src/bots/types'
import { ctx, nodeEngine } from '../helpers'

const choose = (bot: Bot, moves: string, over = {}) => bot.choose(ctx(nodeEngine(), moves, over))

test('Mirror Fish copies, then copes', async () => {
  expect(mirrored('e2e4')).toBe('e7e5')
  expect(await choose(mirror, 'g1f3')).toEqual({ uci: 'g8f6', note: 'Same to you' })
  expect((await choose(mirror, 'e2e4 e7e5 f1c4 f8c5 c4f7')).note).toContain('copy')
})
