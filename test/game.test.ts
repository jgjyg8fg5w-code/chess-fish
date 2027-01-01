import { expect, test, vi } from 'vitest'
import { Game, type Player } from '../src/game'
import { nodeEngine, policy, seeded } from './helpers'

const p = (bot: string | null): Player => ({ bot, strength: 20, rating: 1500, level: 2 })
const make = (w: string | null, b: string | null, moves = '') =>
  new Game({ w: p(w), b: p(b) }, nodeEngine(), policy, moves.split(' ').filter(Boolean), seeded(), async () => {})
const until = (f: () => boolean) => vi.waitFor(() => { if (!f()) throw new Error('not yet') }, { timeout: 15000, interval: 10 })

test('the bot answers a human move', async () => {
  const g = make(null, 'stockfish')
  void g.run()
  expect(g.move('e2e5')).toBe(false)
  expect(g.move('e2e4')).toBe(true)
  await until(() => g.pos.moves.length === 2 && g.humanToMove)
  expect(g.error).toBe('')
})

test('undo while the bot is thinking drops its move', async () => {
  const g = make(null, 'brilliant')
  void g.run()
  g.move('e2e4')
  await until(() => g.thinking)
  g.undo()
  await new Promise((r) => setTimeout(r, 800))
  expect(g.pos.moves).toEqual([])
  expect(g.thinking).toBe(false)
})

test('undo after the reply returns to your own turn', async () => {
  const g = make(null, 'mirror')
  void g.run()
  g.move('e2e4')
  await until(() => g.pos.moves.length === 2)
  g.undo()
  expect(g.pos.moves).toEqual([])
})

test('a fast human reply does not leak into the premove', async () => {
  const g = make(null, 'premove', 'e2e4 e7e5')
  void g.run()
  g.move('a2a4') // played at once, while the premove is still being chosen
  await until(() => g.pos.moves.length === 4)
  expect(g.notes.b).toMatch(/Premove/)
})

test('pausing stops a watched game and it resumes', async () => {
  const g = make('greedy', 'mirror')
  void g.run()
  await until(() => g.pos.moves.length >= 4)
  g.setPaused(true)
  const n = g.pos.moves.length
  await new Promise((r) => setTimeout(r, 500))
  expect(g.pos.moves.length).toBe(n)
  g.setPaused(false)
  await until(() => g.pos.moves.length > n)
})

test('evaluation is from White’s side, and a finished game resumes as finished', async () => {
  const g = make(null, 'stockfish', 'f2f3 e7e5 g2g4 d8h4')
  g.setEval(true)
  expect(g.result?.score).toBe('0-1')
  expect(g.evals[4]).toBeLessThan(-29000)
  expect(g.pgn(new Date(2027, 0, 1))).toMatch(/\[Date "2027.01.01"\][\s\S]*Qh4# 0-1/)
})
