import { expect, test } from 'vitest'
import { legalMoves, toUci } from '../src/position'
import { Chess } from 'chess.js'
import { policy } from './helpers'

const top = async (fen: string, r = 1500) => (await policy(fen, r))[0][0]

test('opens like a person', async () => {
  const p = await policy(new Chess().fen(), 1500)
  expect(p.slice(0, 2).map((m) => m[0]).sort()).toEqual(['d2d4', 'e2e4'])
  expect(p.reduce((a, m) => a + m[1], 0)).toBeCloseTo(1)
})

test('sees the board the right way round as Black', async () => {
  const c = new Chess()
  ;['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Bxc6'].forEach((m) => c.move(m))
  expect(await top(c.fen())).toBe('d7c6')
})

test('promotes to a queen with either colour', async () => {
  expect(await top('8/P5k1/8/8/8/8/6K1/8 w - - 0 1')).toBe('a7a8q')
  expect(await top('8/6k1/8/8/8/8/p5K1/8 b - - 0 1')).toBe('a2a1q')
})

test('covers every legal move', async () => {
  const fen = 'r3k2r/pPppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1'
  const p = await policy(fen, 1500)
  expect(p.map((m) => m[0]).sort()).toEqual(legalMoves(new Chess(fen)).map(toUci).sort())
})
