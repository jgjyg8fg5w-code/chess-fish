import { expect, test } from 'vitest'
import { premove } from '../../src/bots/premove'
import { board, findLegal } from '../../src/position'
import { ctx, nodeEngine } from '../helpers'

test('Premove Fish commits before the reply and obeys the commitment', async () => {
  const e = nodeEngine(), bot = premove, mem: { lock?: { key: string; uci: string | null } } = {}
  await bot.prepare!(ctx(e, 'e2e4 e7e5 g1f3', { mem }))
  const locked = mem.lock!.uci!
  // A reply nobody would predict: if the premove is still legal, it must be played.
  const moves = 'e2e4 e7e5 g1f3 a7a5'
  const c = await bot.choose(ctx(e, moves, { mem }))
  expect(findLegal(board({ moves: moves.split(' ') }), locked)).toBeTruthy()
  expect(c).toEqual({ uci: locked, note: 'Premoved' })
})

test('Premove Fish cancels an illegal premove, and ignores one from an undone line', async () => {
  const e = nodeEngine(), bot = premove
  const illegal = await bot.choose(ctx(e, 'e2e4 e7e5', { mem: { lock: { key: 'e2e4', uci: 'a1a5' } } }))
  expect(illegal.note).toContain('cancelled')
  const stale = await bot.choose(ctx(e, 'd2d4 d7d5', { mem: { lock: { key: 'e2e4', uci: 'a2a3' } } }))
  expect(stale.note).not.toBe('Premoved')
})
