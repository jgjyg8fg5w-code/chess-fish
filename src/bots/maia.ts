import { board } from '../position'
import { sample } from './common'
import type { Bot } from './types'

export const maia: Bot = {
  id: 'maia', name: 'Maia', option: 'rating',
  blurb: 'Learned from real games. Plays the moves, and the mistakes, of a person at the rating you pick.',
  async choose(ctx) {
    const policy = await ctx.policy(board(ctx.pos).fen(), ctx.rating)
    // Keep the variety but drop the long tail of moves almost nobody plays.
    const likely = policy.filter(([, p], i) => i === 0 || p >= 0.03)
    const [uci, p] = sample(likely, (m) => m[1], ctx.rng)
    return { uci, note: `A ${Math.max(1, Math.round(p * 100))}% move at ${ctx.rating}` }
  },
}
