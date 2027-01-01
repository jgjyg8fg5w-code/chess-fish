import { expect, test } from 'vitest'
import { tricky, trapValue } from '../../src/bots/tricky'
import type { Bot } from '../../src/bots/types'
import { ctx, nodeEngine } from '../helpers'

const choose = (bot: Bot, moves: string, over = {}) => bot.choose(ctx(nodeEngine(), moves, over))
const ITALIAN = 'e2e4 e7e5 g1f3 b8c6 f1c4 g8f6'

test('trapValue rewards replies that look good and lose', () => {
  const l = (score: number, glance: number) => ({ uci: 'a1a2', score, glance, pv: [] })
  expect(trapValue([l(0, 0), l(-500, 100)])).toBeGreaterThan(300)
  expect(trapValue([l(0, 100), l(-500, -500)])).toBeLessThan(5)
})

test('Tricky Fish keeps quiet about its traps', async () => {
  const c = await choose(tricky, ITALIAN)
  expect(c.tell).toBeTruthy()
  expect(c.tell).not.toMatch(/trap/i)
})
