import { after, board, findLegal, outcome } from '../position'
import { keyOf, quick } from './common'
import type { Bot } from './types'


export const premove: Bot = {
  id: 'premove', name: 'Premove Fish', option: 'level',
  blurb: 'Commits to its next move before you have made yours. If the move is legal, it has to play it.',
  async prepare(ctx) {
    const key = keyOf(ctx.pos)
    if (ctx.mem.lock?.key === key) return 'Premove locked in'
    const reply = await quick(ctx, 250)
    const next = after(ctx.pos, reply)
    const uci = outcome(board(next)) ? null : (await ctx.search(next, { ms: 350 })).best
    ctx.mem.lock = { key, uci }
    return 'Premove locked in'
  },
  async choose(ctx) {
    const lock = ctx.mem.lock
    const mine = lock?.key === keyOf({ moves: ctx.pos.moves.slice(0, -1) }) && ctx.pos.moves.length > 0
    if (mine && lock.uci && findLegal(board(ctx.pos), lock.uci)) return { uci: lock.uci, note: 'Premoved' }
    return { uci: await quick(ctx, mine ? 80 : 400), note: mine ? 'Premove cancelled, had to think' : 'Ready to premove' }
  },
}
