import { ALL_MOVES, MATE, type Line } from '../engine'
import { after, board, outcome } from '../position'
import { all, sound } from './common'
import type { Bot } from './types'

/** How much the opponent is expected to lose by playing what looks good at a glance. */
export function trapValue(replies: Line[]): number {
  if (replies.length < 2) return 0
  const best = replies[0].score
  const top = Math.max(...replies.map((r) => r.glance))
  let sum = 0, lost = 0
  for (const r of replies) {
    const p = Math.exp(Math.max(-3000, r.glance - top) / 60)
    sum += p
    lost += p * Math.min(best - r.score, 600)
  }
  return lost / sum
}

export const tricky: Bot = {
  id: 'tricky', name: 'Tricky Fish', option: 'level',
  blurb: 'Picks the position where the natural reply is the losing one.',
  async choose(ctx) {
    const { lines } = await all(ctx, 500)
    if (lines[0].score > MATE) return { uci: lines[0].uci, note: 'No more tricks needed', tell: 'Looking pleased' }
    let pick = { uci: lines[0].uci, value: -Infinity, trap: 0 }
    for (const l of sound(lines, 130).slice(0, 5)) {
      const next = after(ctx.pos, l.uci)
      if (outcome(board(next))) continue
      const trap = trapValue((await ctx.search(next, { ms: 220, multipv: ALL_MOVES })).lines)
      const value = trap + l.score
      if (value > pick.value) pick = { uci: l.uci, value, trap }
    }
    return { uci: pick.uci, note: pick.trap > 60 ? 'Set a trap' : 'Nothing up its sleeve', tell: 'Up to something' }
  },
}
