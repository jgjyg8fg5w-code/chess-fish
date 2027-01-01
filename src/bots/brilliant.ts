import { board, sacrifice } from '../position'
import { all, maxBy, sound } from './common'
import type { Bot } from './types'

export const brilliant: Bot = {
  id: 'brilliant', name: 'Brilliant Fish', option: 'level',
  blurb: 'Gives up material whenever it can get away with it.',
  async choose(ctx) {
    const { lines } = await all(ctx, 1000)
    const fen = board(ctx.pos).fen()
    const offers = sound(lines, 180, -130)
      .map((l) => ({ l, sac: sacrifice(fen, l.uci) }))
      .filter((o) => o.sac >= 1)
    if (!offers.length) return { uci: lines[0].uci, note: 'Looking for a sacrifice' }
    const pick = maxBy(offers, (o) => Math.min(o.sac, 9) * 35 + o.l.score)
    return { uci: pick.l.uci, note: pick.sac >= 2 ? '!! Material on offer' : 'Offering a pawn' }
  },
}
