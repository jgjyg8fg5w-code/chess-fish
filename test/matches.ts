import { expect, test } from 'vitest'
import { Game, type Player } from '../src/game'
import { nodeEngine, policy, seeded } from './helpers'

const p = (bot: string): Player => ({ bot, strength: 20, rating: 1500, level: 3 })

/** Plays whole games, checking that they finish cleanly. */
export function match(w: string, b: string, expected?: string) {
  test.concurrent(`${w} v ${b}`, async () => {
    const g = new Game({ w: p(w), b: p(b) }, nodeEngine(25), policy, [], seeded(7), async () => {})
    await g.run()
    expect(g.error).toBe('')
    expect(g.result, 'game should finish').toBeTruthy()
    console.log(`${w} v ${b}: ${g.result!.text}, ${g.pos.moves.length} plies`)
    if (expected) expect(g.result!.score).toBe(expected)
  }, 90000)
}
