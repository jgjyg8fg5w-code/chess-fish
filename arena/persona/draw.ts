import { board } from '../../src/position'
import type { Persona } from '../run'

const cap = (v: number) => Math.max(-1000, Math.min(1000, v))

/** How close to nothing the judge thinks the position is, split by where it started. */
export const persona: Persona = async (s) => {
  const abs = Math.abs(cap(s.score)), best = cap(s.best)
  const c = board({ moves: [...s.pos.moves, s.choice.uci] })
  const men = c.board().flat().filter((p) => p && p.type !== 'p' && p.type !== 'k').length
  return {
    abs,
    absAhead: best > 50 ? abs : NaN,
    absLevel: Math.abs(best) <= 50 ? abs : NaN,
    lossWorse: best < -50 ? best - cap(s.score) : NaN,
    overshoot: best > 50 ? (s.score < -60 ? 100 : 0) : NaN,
    within30: abs <= 30 ? 100 : 0,
    men,
    took: c.history({ verbose: true }).at(-1)!.captured ? 100 : 0,
  }
}
