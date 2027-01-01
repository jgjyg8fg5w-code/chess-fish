import { all, sample } from './common'
import type { Bot } from './types'

export const drunk: Bot = {
  id: 'drunk', name: 'Drunk Fish',
  blurb: 'Starts sharp and has a drink every few moves. Survive the opening.',
  async choose(ctx) {
    const { lines } = await all(ctx, 500)
    const n = Math.floor(ctx.pos.moves.length / 2)
    const blur = 5 + n * n * 0.35
    const top = lines[0].score
    const pick = sample(lines, (l) => Math.exp(Math.max(l.score - top, -3000) / blur), ctx.rng)
    const drinks = Math.floor(n / 4)
    return { uci: pick.uci, note: drinks ? `${drinks} drink${drinks > 1 ? 's' : ''} in` : 'Stone-cold sober' }
  },
}
