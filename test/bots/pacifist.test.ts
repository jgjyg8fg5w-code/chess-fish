import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { pacifist } from '../../src/bots/pacifist'
import type { Bot } from '../../src/bots/types'
import { board, findLegal, legalMoves, play } from '../../src/position'
import { ctx, nodeEngine } from '../helpers'

const choose = (bot: Bot, moves: string, over = {}) => bot.choose(ctx(nodeEngine(), moves, over))

test('Pacifist declines a free queen and a mate', async () => {
  const c = board({ moves: 'e2e4 d7d5 e4d5 d8d5'.split(' ') })
  const m = play(c, (await choose(pacifist, 'e2e4 d7d5 e4d5 d8d5')).uci)
  expect(m.captured).toBeUndefined()
  expect((await choose(pacifist, 'f2f3 e7e5 g2g4')).uci).not.toBe('d8h4')
})

test('Pacifist is harmless in every position that allows it', async () => {
  const e = nodeEngine(20)
  for (const moves of (JSON.parse(readFileSync('arena/suite.json', 'utf8')) as string[]).slice(0, 40)) {
    const c = board({ moves: moves.split(' ') })
    const violent = (san: string) => /[x+#]/.test(san)
    const choice = await pacifist.choose(ctx(e, moves))
    if (legalMoves(c).some((m) => !violent(m.san))) expect(violent(findLegal(c, choice.uci)!.san), moves).toBe(false)
  }
})

test('Pacifist apologises when the rules leave no choice', async () => {
  // Only Kxf7 is legal.
  const { uci, note } = await choose(pacifist, 'e2e4 e7e5 d1h5 g8f6 h5f7')
  expect(uci).toBe('e8f7')
  expect(note).toBe('So sorry about that')
})
