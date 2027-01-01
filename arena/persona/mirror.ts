import { VALUE, board, findLegal, play } from '../../src/position'
import type { Persona } from '../run'

const flip = (s: string) => s[0] + (9 - +s[1])

/** How often it copies, what copying costs, and how alike the two sides look afterwards. */
export const persona: Persona = async ({ pos, choice, best, score }) => {
  const c = board(pos), last = pos.moves.at(-1) ?? ''
  const copy = last && flip(last) + flip(last.slice(2)) + last.slice(4)
  const copied = choice.uci === copy
  const loss = Math.max(0, Math.min(1000, best) - Math.max(-1000, Math.min(1000, score)))
  const could = !!copy && !!findLegal(c, copy)
  play(c, choice.uci)
  const men = c.board().flat().filter((s) => s !== null)
  const alike = men.reduce((n, s) => { const t = c.get(flip(s.square) as typeof s.square); return n + (t && t.type === s.type && t.color !== s.color ? 1 : 0) }, 0)
  const mated = c.moves().some((s) => s.endsWith('#'))
  return {
    'copied%': copied ? 100 : 0, ...(could ? { 'kept%': copied ? 100 : 0 } : {}),
    ...(copied ? { copyLoss: loss, 'ruined%': mated || loss >= VALUE.q * 75 ? 100 : 0 } : { ownLoss: loss }),
    'alike%': (100 * alike) / men.length,
  }
}
