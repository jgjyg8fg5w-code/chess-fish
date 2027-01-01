import type { Color } from 'chess.js'
import { Chess, type PieceSymbol, type Square } from 'chess.js'
import { board, kingSquare, legalMoves, play, turnOf } from '../../src/position'
import type { Persona } from '../run'

const UNITS: Record<PieceSymbol, number> = { p: 1, n: 2, b: 2, r: 3, q: 5, k: 0 }

/**
 * Attack units on `foe`'s king, as in old engine textbooks: each piece bearing on the ring counts once by
 * weight, plus ring squares nobody but the king covers, plus checks that can't simply be captured.
 */
export function danger(c: Chess, foe: Color): number {
  const me = foe === 'w' ? 'b' : 'w', k = kingSquare(c, foe)
  const hitters = new Set<Square>()
  let v = 0
  for (let f = -1; f <= 1; f++) for (let r = -1; r <= 1; r++) {
    const file = String.fromCharCode(k.charCodeAt(0) + f), rank = +k[1] + r
    if (file < 'a' || file > 'h' || rank < 1 || rank > 8) continue
    const sq = `${file}${rank}` as Square
    const on = c.attackers(sq, me).filter((s) => c.get(s)!.type !== 'k')
    on.forEach((s) => hitters.add(s))
    if (on.length && c.attackers(sq, foe).every((s) => s === k)) v += 1.5
  }
  for (const s of hitters) v += UNITS[c.get(s)!.type]
  // Checks available if it were the attacker's turn.
  const parts = c.fen().split(' ')
  if (parts[1] !== me) { if (c.inCheck()) return v + 2; parts[1] = me; parts[3] = '-' }
  const d = new Chess(parts.join(' '))
  for (const m of legalMoves(d)) if (/[+#]/.test(m.san) && !d.attackers(m.to, foe).filter((s) => s !== k).length) v += 1
  return v
}

/** Pressure after the best reply, so a pointless check that is simply answered earns nothing. */
export const persona: Persona = async (s) => {
  const foe = turnOf(s.pos) === 'w' ? 'b' : 'w', c = board(s.pos)
  const before = danger(c, foe)
  play(c, s.choice.uci)
  if (c.isGameOver()) return { mated: c.isCheckmate() ? 100 : 0 }
  const now = danger(c, foe)
  const moves = [...s.pos.moves, s.choice.uci]
  const { lines } = await s.engine.search({ moves }, { ms: 300 })
  const pv = lines[0]?.pv.slice(0, 5) ?? []
  const later: number[] = []
  pv.forEach((m, i) => { play(c, m); if (i % 2 === 0) later.push(danger(c, foe)) })
  const check = /\+/.test(board({ moves }).history().at(-1)!)
  const end = later.at(-1) ?? now
  const keep = (['w', 'b'] as const).every((x) => c.findPiece({ type: 'q', color: x }).length) ? 100 : 0
  return { now, reply: later[0] ?? now, later: end, gain: end - before, check: check ? 100 : 0, queens: keep, lost: s.score < -150 ? 100 : 0 }
}
