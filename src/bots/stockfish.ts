import { strengthElo } from './common'
import type { Bot } from './types'

export const stockfish: Bot = {
  id: 'stockfish', name: 'Stockfish', option: 'strength',
  blurb: 'The strongest engine there is. Turn it down if you want a chance.',
  async choose(ctx) {
    const r = await ctx.search(ctx.pos, { ms: 700, elo: strengthElo(ctx.strength) })
    return { uci: r.best, note: r.depth ? `Searched to depth ${r.depth}` : 'Moved' }
  },
}
