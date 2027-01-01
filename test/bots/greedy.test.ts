import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { greedy } from '../../src/bots/greedy'
import type { Bot } from '../../src/bots/types'
import { VALUE, board, findLegal, legalMoves } from '../../src/position'
import { ctx, nodeEngine } from '../helpers'

const choose = (bot: Bot, moves: string, over = {}) => bot.choose(ctx(nodeEngine(), moves, over))

test('Greedy Fish takes the biggest piece', async () => {
  // Nc3 can take the queen on d5.
  expect((await choose(greedy, 'e2e4 d7d5 e4d5 d8d5 b1c3 a7a6')).uci).toBe('c3d5')
})

test('Greedy Fish takes the biggest piece in every position', async () => {
  const e = nodeEngine(20)
  for (const moves of (JSON.parse(readFileSync('arena/suite.json', 'utf8')) as string[]).slice(0, 40)) {
    const c = board({ moves: moves.split(' ') })
    const most = Math.max(0, ...legalMoves(c).map((m) => (m.captured ? VALUE[m.captured] : 0)))
    const m = findLegal(c, (await greedy.choose(ctx(e, moves))).uci)!
    expect(m.captured ? VALUE[m.captured] : 0, moves).toBe(most)
  }
})

const NEARLY = 'a2a4 b7b5 a4b5 a7a6 b5a6 b8c6 d2d4 a8b8 a6a7 b8b7 g1f3'
test('Greedy Fish eats before it promotes, and promotes when there is nothing to eat', async () => {
  // e5 can be taken, and a8 is free.
  expect((await choose(greedy, `${NEARLY} e7e5`)).uci.slice(2)).toBe('e5')
  const m = await choose(greedy, `${NEARLY} g7g6`)
  expect(m).toMatchObject({ uci: 'a7a8q', note: 'Wanted a bigger piece' })
})
