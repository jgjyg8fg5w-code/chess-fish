import { expect, test } from 'vitest'
import { mirror, mirrored } from '../../src/bots/mirror'
import type { Bot } from '../../src/bots/types'
import { board, findLegal } from '../../src/position'
import { ctx, nodeEngine } from '../helpers'

const choose = (bot: Bot, moves: string, over = {}) => bot.choose(ctx(nodeEngine(), moves, over))

test('Mirror Fish copies, then copes', async () => {
  expect(mirrored('e2e4')).toBe('e7e5')
  expect(await choose(mirror, 'g1f3')).toEqual({ uci: 'g8f6', note: 'Same to you' })
  expect((await choose(mirror, 'e2e4 e7e5 f1c4 f8c5 c4f7')).note).toContain('copy')
})

test('Mirror Fish copies Black too, captures and castling included', async () => {
  expect((await choose(mirror, 'e2e4 c7c5')).uci).toBe('c2c4')
  expect((await choose(mirror, 'e2e4 e7e5 g1f3 g8f6 f3e5')).uci).toBe('f6e4')
  expect((await choose(mirror, 'e2e4 e7e5 g1f3 g8f6 f1c4 f8c5 e1g1')).uci).toBe('e8g8')
})

test('Mirror Fish puts up with a merely bad copy', async () => {
  expect((await choose(mirror, 'f2f3 f7f6 g2g4')).uci).toBe('g7g5')
})

test.each([
  ['hangs the queen', 'e2e4 e7e5 d1h5', 'd8h4'],
  ['allows mate', 'd2d4 d7d5 d1d3 d8d6 d3f5', 'd6f4'],
])('Mirror Fish stops copying when it %s', async (_, moves, copy) => {
  const { uci, note } = await choose(mirror, moves)
  const c = board({ moves: moves.split(' ') })
  expect(findLegal(c, copy)).toBeTruthy()
  expect(uci).not.toBe(copy)
  expect(findLegal(c, uci)).toBeTruthy()
  expect(note).toBe('Not copying that one')
})
