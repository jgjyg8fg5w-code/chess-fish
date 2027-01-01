import type { Chess } from 'chess.js'
import { ALL_MOVES, MATE, type Line } from '../engine'
import { VALUE, after, board, play } from '../position'
import { all, maxBy, verify } from './common'
import type { Bot } from './types'

const key = (c: Chess) => c.fen().split(' ', 4).join(' ')

/** How much there is left to play for: 0 is a dead draw, about 90 a full board. */
export function life(c: Chess): number {
  const men = c.board().flat().filter((p) => p && p.type !== 'k').map((p) => p!)
  const bishops = men.filter((p) => p.type === 'b')
  const shade = (s: string) => (s.charCodeAt(0) + +s[1]) % 2
  const opposite = bishops.length === 2 && bishops[0].color !== bishops[1].color && shade(bishops[0].square) !== shade(bishops[1].square)
    && men.every((p) => p.type === 'p' || p.type === 'b')
  return men.reduce((s, p) => s + VALUE[p.type], 0) * (opposite ? 0.4 : 1) + (men.some((p) => p.type === 'q') ? 8 : 0)
}

/** How likely the opponent is to let a lost game slip to a draw, going by what looks good at a glance. */
export function slip(replies: Line[]): number {
  const top = Math.max(...replies.map((r) => r.glance))
  let sum = 0, drawn = 0
  for (const r of replies) {
    const p = Math.exp(Math.max(-3000, r.glance - top) / 80)
    sum += p
    if (r.score < 60) drawn += p
  }
  return drawn / sum
}

export const draw: Bot = {
  id: 'draw', name: 'Drawfish', option: 'level',
  blurb: 'Wants exactly nothing. Steers every position to dead level.',
  async choose(ctx) {
    const { lines } = await all(ctx, 500)
    const c = board(ctx.pos), past = new Map<string, number>()
    for (const h = board(ctx.pos); ; ) { past.set(key(h), (past.get(key(h)) ?? 0) + 1); if (!h.undo()) break }
    const now = life(c), ply = ctx.pos.moves.length
    /** Distance from a draw. Being a little worse is riskier than being a little better. */
    const off = (v: number) => (v < 0 ? -1.4 * v : v)
    const near = [...lines].sort((a, b) => off(a.score) - off(b.score)).slice(0, 7)
    const deep = await verify(ctx, near, 700)
    const level = Math.min(...deep.map((l) => off(l.score)))
    const look = (l: Line) => {
      play(c, l.uci)
      const again = past.get(key(c)) ?? 0, over = c.isGameOver()
      c.undo()
      const pv = l.pv.slice(0, 5)
      pv.forEach((u) => play(c, u))
      const left = life(c)
      pv.forEach(() => c.undo())
      return { again, over, calm: now - left }
    }
    const value = (l: Line) => {
      const { again, calm } = look(l)
      return -off(l.score) + Math.min(20, calm) * 1.5 + (again ? (level > 40 || ply > 80 ? 30 : -40) : 0)
    }
    let pick = maxBy(deep.filter((l) => off(l.score) <= level + 30), value)
    if (deep[0].score < -250 && deep[0].score > -MATE) {
      let best = 0
      for (const l of deep.filter((l) => l.score > deep[0].score - 200).slice(0, 4)) {
        play(c, l.uci)
        const done = c.isGameOver()
        c.undo()
        if (done) continue
        const odds = slip((await ctx.search(after(ctx.pos, l.uci), { ms: 100, multipv: ALL_MOVES })).lines)
        if (odds > best + 0.05) { best = odds; pick = l }
      }
    }
    return { uci: pick.uci, note: Math.abs(pick.score) < 30 ? 'Perfectly level' : pick.score > 0 ? 'Uncomfortably ahead' : 'Fighting for a draw' }
  },
}
