import { ALL_MOVES, MATE, type Line } from '../engine'
import { after, board, outcome } from '../position'
import { all, maxBy, sound, verify } from './common'
import type { Bot } from './types'

/** How much the opponent is expected to lose, going by what people play or else by what looks good at a glance. */
export function trapValue(replies: Line[], people?: [string, number][] | null): number {
  if (replies.length < 2) return 0
  const best = replies[0].score
  const top = Math.max(...replies.map((r) => r.glance))
  const odds = people && new Map(people)
  let sum = 0, lost = 0
  for (const r of replies) {
    const p = odds ? odds.get(r.uci) ?? 0 : Math.exp(Math.max(-3000, r.glance - top) / 60)
    sum += p
    lost += p * Math.min(best - r.score, 600)
  }
  return sum ? lost / sum : 0
}

export const tricky: Bot = {
  id: 'tricky', name: 'Tricky Fish', option: 'level', studiesPeople: true,
  blurb: 'Picks the position where the natural reply is the losing one.',
  async choose(ctx) {
    const { lines } = await all(ctx, 350)
    if (lines[0].score > MATE) return { uci: lines[0].uci, note: 'No more tricks needed', tell: 'Looking pleased' }
    // Plenty of sound moves first, then a closer look at the most promising few.
    const traps = new Map<string, number>()
    const screen = sound(lines, 130).slice(0, 8)
    for (const l of screen) {
      const next = after(ctx.pos, l.uci), c = board(next)
      if (outcome(c)) continue
      const { lines: replies } = await ctx.search(next, { ms: 110, multipv: ALL_MOVES })
      const people = traps.size < 6 ? await ctx.human?.(c.fen(), 1400).catch(() => null) : null
      traps.set(l.uci, trapValue(replies, people))
    }
    const worth = (l: Line) => (traps.get(l.uci) ?? 0) * 0.8 + l.score
    const few = screen.filter((l) => traps.has(l.uci)).sort((a, b) => worth(b) - worth(a)).slice(0, 3)
    if (!few.length) return { uci: lines[0].uci, note: 'Nothing up its sleeve', tell: 'Up to something' }
    const deep = sound(await verify(ctx, [...new Set([...few, lines[0]])], 350), 90)
    const best = maxBy(deep, worth), pick = { uci: best.uci, trap: traps.get(best.uci) ?? 0 }
    return { uci: pick.uci, note: pick.trap > 60 ? 'Set a trap' : 'Nothing up its sleeve', tell: 'Up to something' }
  },
}
