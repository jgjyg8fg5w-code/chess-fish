import { expect, test } from 'vitest'
import { Aborted, ALL_MOVES, MATE } from '../src/engine'
import { board, legalMoves, sacrifice } from '../src/position'
import { nodeEngine } from './helpers'

const pos = { moves: 'e2e4 e7e5 g1f3 b8c6 f1c4 f8c5'.split(' ') }

test('scores every legal move exactly once, best first', async () => {
  const { lines } = await nodeEngine().search(pos, { ms: 500, multipv: ALL_MOVES })
  expect(new Set(lines.map((l) => l.uci)).size).toBe(legalMoves(board(pos)).length)
  expect(lines.every((l, i) => !i || lines[i - 1].score >= l.score)).toBe(true)
})

test('a weakened search does not weaken the next one', async () => {
  const log: string[] = []
  const e = nodeEngine(60, log)
  await e.search(pos, { ms: 50, elo: 1320 })
  await e.search(pos, { ms: 50 })
  expect(log.filter((l) => l.includes('LimitStrength')).map((l) => l.split(' ').at(-1))).toEqual(['true', 'false'])
})

test('aborting stops a search and leaves the queue usable', async () => {
  const e = nodeEngine()
  const ac = new AbortController()
  const long = e.search(pos, { ms: 1e6 }, ac.signal)
  const next = e.search(pos, { ms: 50 })
  setTimeout(() => ac.abort(), 300)
  await expect(long).rejects.toBeInstanceOf(Aborted)
  expect((await next).best).toMatch(/^[a-h]/)
})

test('mates score beyond MATE for the right side', async () => {
  const e = nodeEngine()
  const r = await e.search({ moves: 'f2f3 e7e5 g2g4'.split(' ') }, { ms: 100, multipv: ALL_MOVES })
  expect(r.lines[0].uci).toBe('d8h4')
  expect(r.lines[0].score).toBeGreaterThan(MATE)
})

test('sacrifice() counts material really on offer', () => {
  const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
  expect(sacrifice(start, 'e2e4')).toBe(0)
  // Bxh7+ gives a bishop for a pawn.
  expect(sacrifice('rnbq1rk1/ppp2ppp/4pn2/3p4/3P4/3BPN2/PPP2PPP/RNBQK2R w KQ - 0 1', 'd3h7')).toBe(2)
  // An even trade is not a sacrifice.
  expect(sacrifice('4k3/3r4/2p5/3n4/8/2N5/8/3RK3 w - - 0 1', 'c3d5')).toBe(0)
})

test('covers every move wherever the search is cut off', async () => {
  const e = nodeEngine()
  for (const ms of [60, 75, 90, 150, 230, 340, 480, 700]) {
    const { lines } = await e.search(pos, { ms, multipv: ALL_MOVES })
    expect(new Set(lines.map((l) => l.uci)).size, `${ms}`).toBe(33)
    expect(lines.length).toBe(33)
  }
})

test('can look at just a few moves', async () => {
  const only = ['d2d3', 'a2a3']
  const { lines } = await nodeEngine().search(pos, { ms: 300, multipv: 2, only })
  expect(lines.map((l) => l.uci).sort()).toEqual([...only].sort())
})
