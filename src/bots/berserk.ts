import type { Chess, Color, PieceSymbol, Square } from 'chess.js'
import { MATE, type Line } from '../engine'
import { VALUE, board, kingSquare, legalMoves, play, toUci } from '../position'
import { all, maxBy, verify } from './common'
import type { Bot } from './types'

const BITE: Record<PieceSymbol, number> = { p: 1, n: 2.5, b: 2.5, r: 3.5, q: 5, k: 0 }

/** How hot it is around the enemy king, in rough centipawns. */
export function heat(c: Chess, me: Color): number {
  const foe = me === 'w' ? 'b' : 'w', k = kingSquare(c, foe)
  const kf = k.charCodeAt(0) - 97, kr = +k[1], mine = kingSquare(c, me).charCodeAt(0) - 97
  const hitters = new Set<Square>()
  let bare = 0
  for (let f = Math.max(0, kf - 1); f <= Math.min(7, kf + 1); f++) for (let r = Math.max(1, kr - 1); r <= Math.min(8, kr + 1); r++) {
    const sq = (String.fromCharCode(97 + f) + r) as Square
    const on = c.attackers(sq, me).filter((s) => c.get(s)!.type !== 'k')
    on.forEach((s) => hitters.add(s))
    if (on.length && c.attackers(sq, foe).every((s) => s === k)) bare++
  }
  let units = 0, v = bare * 10
  for (const s of hitters) units += BITE[c.get(s)!.type]
  v += units * (6 + units)
  const files = new Map<number, { shield: number; ram: number; heavy: number }>()
  for (const p of c.board().flat()) if (p) {
    const f = p.square.charCodeAt(0) - 97, r = +p.square[1], near = Math.abs(f - kf)
    if (p.color === me && p.type !== 'k' && p.type !== 'p') v += Math.max(0, 5 - Math.max(near, Math.abs(r - kr))) * BITE[p.type]
    if (near > 1) continue
    const at = files.get(f) ?? { shield: 0, ram: 0, heavy: 0 }
    if (p.type === 'p' && p.color === foe) at.shield++
    else if (p.type === 'p') at.ram = Math.max(at.ram, me === 'w' ? r - 2 : 7 - r)
    else if (p.color === me && (p.type === 'r' || p.type === 'q')) at.heavy++
    files.set(f, at)
  }
  // Pawns storm only when they aren't the ones sheltering its own king.
  const storm = Math.abs(mine - kf) > 2 && (kr === 1 || kr === 8) ? 1 : 0.3
  for (const a of files.values()) v += (a.shield ? 0 : 15) + (a.heavy ? (a.shield ? 6 : 25) : 0) + a.ram * 7 * storm
  if (c.findPiece({ type: 'q', color: me }).length) v += 40
  return v
}

const army = (c: Chess, me: Color) => c.board().flat().reduce((s, p) => s + (p && p.type !== 'k' ? (p.color === me ? 1 : -1) * VALUE[p.type] : 0), 0)

export const berserk: Bot = {
  id: 'berserk', name: 'Berserker', option: 'level',
  blurb: 'Everything goes at your king. Defence is someone else’s problem.',
  async choose(ctx) {
    const { lines } = await all(ctx, 500)
    if (lines[0].score > MATE) return { uci: lines[0].uci, note: 'Found your king' }
    const c = board(ctx.pos), me = c.turn(), moves = new Map(legalMoves(c).map((m) => [toUci(m), m]))
    const own = army(c, me)
    /** The attack a move starts, and what is left of it once the opponent has answered well. */
    const fury = (l: Line, pv: string[]) => {
      let v = 0, n = 0
      pv.forEach((u, i) => { play(c, u); if (i % 2 === 0) { v += heat(c, me); n++ } })
      const spent = Math.max(0, own - army(c, me))
      pv.forEach(() => c.undo())
      return v / n + Math.min(3, spent) * 12 - (moves.get(l.uci)!.piece === 'k' ? 25 : 0)
    }
    const top = lines[0].score
    const near = lines.filter((l) => l.score >= top - 200)
      .map((l) => ({ l, v: fury(l, [l.uci]) + (l.score - top) * 0.3 })).sort((a, b) => b.v - a.v).slice(0, 7).map((x) => x.l)
    const deep = await verify(ctx, near.includes(lines[0]) ? near : [...near, lines[0]], 800)
    const best = deep[0].score
    if (best > MATE) return { uci: deep[0].uci, note: 'Found your king' }
    const floor = Math.max(best - 110, Math.min(best - 25, -90))
    const pick = maxBy(deep.filter((l) => l.score >= floor), (l) => fury(l, l.pv.slice(0, 5)) + (l.score - best) * 0.4)
    play(c, pick.uci)
    return { uci: pick.uci, note: c.inCheck() ? 'Check!' : 'Closing in' }
  },
}
