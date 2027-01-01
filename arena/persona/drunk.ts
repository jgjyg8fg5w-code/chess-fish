import type { Persona } from '../run'

const cap = (v: number) => Math.max(-1000, Math.min(1000, v))

/** Loss by how long the evening has been, and how often it can't leave the last piece alone. */
export const persona: Persona = async ({ pos, choice, best, score }) => {
  const loss = Math.max(0, cap(best) - cap(score)), n = pos.moves.length / 2, last = pos.moves.at(-2)!
  const at = (from: number, to: number) => (n >= from && n < to ? loss : NaN)
  const same = choice.uci.slice(0, 2) === last.slice(2, 4)
  return {
    'loss<8': at(0, 8), 'loss<16': at(8, 16), 'loss<24': at(16, 24), 'loss24+': at(24, 999),
    'samePiece%': same ? 100 : 0, 'backAgain%': same && choice.uci.slice(2, 4) === last.slice(0, 2) ? 100 : 0,
  }
}
