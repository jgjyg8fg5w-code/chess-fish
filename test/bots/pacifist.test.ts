import { expect, test } from 'vitest'
import { pacifist } from '../../src/bots/pacifist'
import type { Bot } from '../../src/bots/types'
import { board, play } from '../../src/position'
import { ctx, nodeEngine } from '../helpers'

const choose = (bot: Bot, moves: string, over = {}) => bot.choose(ctx(nodeEngine(), moves, over))

test('Pacifist declines a free queen and a mate', async () => {
  const c = board({ moves: 'e2e4 d7d5 e4d5 d8d5'.split(' ') })
  const m = play(c, (await choose(pacifist, 'e2e4 d7d5 e4d5 d8d5')).uci)
  expect(m.captured).toBeUndefined()
  expect((await choose(pacifist, 'f2f3 e7e5 g2g4')).uci).not.toBe('d8h4')
})
