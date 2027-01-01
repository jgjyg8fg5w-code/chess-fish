import { ALL_MOVES, MATE, type Line } from '../engine'
import { type Pos } from '../position'
import type { Ctx } from './types'

export const MAX_STRENGTH = 20
/** Stockfish's own rating limiter covers 1320 to 3190; the top step removes it. */
export const strengthElo = (s: number) => (s >= MAX_STRENGTH ? undefined : 1320 + (s - 1) * 100)

export const maxBy = <T>(xs: T[], f: (x: T) => number) => xs.reduce((a, b) => (f(b) > f(a) ? b : a))
export const keyOf = (pos: Pos) => pos.moves.join(' ')

/** Every legal move, scored. */
export const all = (ctx: Ctx, ms: number) => ctx.search(ctx.pos, { ms, multipv: ALL_MOVES })
export const quick = async (ctx: Ctx, ms: number) => (await ctx.search(ctx.pos, { ms })).best
/**
 * Searches only these moves, which reaches far deeper than scoring the whole board.
 * Best first. `glance` is kept from the wide search.
 */
export async function verify(ctx: Ctx, from: Line[], ms: number): Promise<Line[]> {
  if (!from.length) return []
  const { lines } = await ctx.search(ctx.pos, { ms, multipv: from.length, only: from.map((l) => l.uci) })
  return lines.map((l) => ({ ...l, glance: from.find((f) => f.uci === l.uci)?.glance ?? l.glance }))
}

/** Moves that don't spoil the position: close to best, and stricter when already worse. */
export function sound(lines: Line[], margin: number, worst = -80): Line[] {
  const best = lines[0].score
  if (best > MATE) return lines.filter((l) => l.score > MATE)
  const floor = best < worst ? best - 50 : Math.max(best - margin, worst)
  return lines.filter((l) => l.score >= floor)
}

export function sample<T>(items: T[], weight: (t: T) => number, rng: () => number): T {
  const w = items.map(weight)
  let r = rng() * w.reduce((a, b) => a + b, 0)
  for (let i = 0; i < items.length; i++) if ((r -= w[i]) <= 0) return items[i]
  return items[0]
}
