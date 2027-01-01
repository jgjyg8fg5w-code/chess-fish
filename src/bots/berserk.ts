import type { Chess, Move } from 'chess.js'
import { MATE } from '../engine'
import { board, findLegal, kingSquare, play, toUci } from '../position'
import { all, maxBy } from './common'
import type { Bot } from './types'

function aggression(c: Chess, m: Move): number {
  const foe = m.color === 'w' ? 'b' : 'w'
  const k = kingSquare(c, foe)
  const dist = (s: string) => Math.max(Math.abs(s.charCodeAt(0) - k.charCodeAt(0)), Math.abs(+s[1] - +k[1]))
  let v = m.piece === 'k' ? -60 : (dist(m.from) - dist(m.to)) * 14
  const next = play(c, toUci(m))
  if (c.inCheck()) v += 80
  for (let f = -1; f <= 1; f++) for (let r = -1; r <= 1; r++) {
    const file = String.fromCharCode(k.charCodeAt(0) + f), rank = +k[1] + r
    if (file >= 'a' && file <= 'h' && rank >= 1 && rank <= 8)
      v += 12 * c.attackers(`${file}${rank}` as typeof next.to, m.color).length
  }
  c.undo()
  return v
}

export const berserk: Bot = {
  id: 'berserk', name: 'Berserker', option: 'level',
  blurb: 'Everything goes at your king. Defence is someone else’s problem.',
  async choose(ctx) {
    const { lines } = await all(ctx, 600)
    if (lines[0].score > MATE) return { uci: lines[0].uci, note: 'Found your king' }
    const c = board(ctx.pos)
    const pick = maxBy(lines.filter((l) => l.score >= lines[0].score - 220), (l) =>
      aggression(c, findLegal(c, l.uci)!) + (l.score - lines[0].score) * 0.4)
    play(c, pick.uci)
    return { uci: pick.uci, note: c.inCheck() ? 'Check!' : 'Closing in' }
  },
}
