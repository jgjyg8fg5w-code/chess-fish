import { ALL_MOVES, MATE } from '../../src/engine'
import type { Persona } from '../run'

const cap = (v: number) => Math.max(-3000, Math.min(3000, v))

/** How far the move falls short of the worst one a deep search can find. */
export const persona: Persona = async (s) => {
  const { lines } = await s.engine.search(s.pos, { ms: 3000, multipv: ALL_MOVES })
  let low = s.score
  for (const l of lines.slice(-4)) low = Math.min(low, await s.judge(s.pos, l.uci))
  return {
    tooGood: cap(s.score) - cap(low),
    'mated%': s.score < -MATE ? 100 : 0,
    'missedMate%': low < -MATE && s.score > -MATE ? 100 : 0,
  }
}
