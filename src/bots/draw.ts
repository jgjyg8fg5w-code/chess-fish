import { board, findLegal } from '../position'
import { all, maxBy } from './common'
import type { Bot } from './types'

export const draw: Bot = {
  id: 'draw', name: 'Drawfish', option: 'level',
  blurb: 'Wants exactly nothing. Steers every position to dead level.',
  async choose(ctx) {
    const { lines } = await all(ctx, 700)
    const level = Math.min(...lines.map((l) => Math.abs(l.score)))
    const c = board(ctx.pos)
    // Among equally level moves, trade something off.
    const pick = maxBy(lines.filter((l) => Math.abs(l.score) <= level + 12),
      (l) => (findLegal(c, l.uci)?.captured ? 100 : 0) - Math.abs(l.score))
    return { uci: pick.uci, note: Math.abs(pick.score) < 30 ? 'Perfectly level' : pick.score > 0 ? 'Uncomfortably ahead' : 'Fighting for a draw' }
  },
}
