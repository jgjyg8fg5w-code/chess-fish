import { MATE } from '../engine'
import { keyOf } from './common'
import { turnOf } from '../position'
import type { Color } from 'chess.js'
import type { Ctx } from './types'

export const LEVELS = ['Gentle', 'Club', 'Full']
/** How much a level trusts first impressions over calculation, and its misjudgement in centipawns. */
const HASTE = [0.5, 0.3, 0]
const BLUR = [150, 65, 0]
const ELO = [1320, 1700, undefined]

/** A number from 0 to 1 that is always the same for the same text. */
function hash(text: string): number {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b)
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35)
  return ((h ^ (h >>> 16)) >>> 0) / 2 ** 32
}

/**
 * Makes a bot fallible without touching its personality. It misjudges its own moves, and
 * misjudges a given move the same way however often it looks. When it studies the
 * opponent's replies it sees clearly, so its plans still make sense.
 */
export function weaken(search: Ctx['search'], level: number, me: Color, seed: number): Ctx['search'] {
  if (!BLUR[level]) return search
  return async (pos, opts) => {
    if (turnOf(pos) !== me) return search(pos, opts)
    if ((opts.multipv ?? 1) === 1 && !opts.only) return search(pos, { ...opts, elo: ELO[level] })
    const r = await search(pos, opts)
    const key = `${seed} ${keyOf(pos)} `
    const lines = r.lines.map((l) => {
      if (Math.abs(l.score) > MATE) return l
      const gauss = Math.sqrt(-2 * Math.log(1 - hash(key + l.uci))) * Math.cos(2 * Math.PI * hash(l.uci + key))
      const glance = Math.max(-1500, Math.min(1500, l.glance))
      return { ...l, score: l.score + (glance - l.score) * HASTE[level] + gauss * BLUR[level] }
    }).sort((a, b) => b.score - a.score)
    return { ...r, best: lines[0]?.uci ?? r.best, lines }
  }
}
