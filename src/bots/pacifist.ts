import type { Move } from 'chess.js'
import { type Line } from '../engine'
import { VALUE, board, legalMoves, toUci } from '../position'
import { all } from './common'
import type { Bot } from './types'

const isCheck = (m: Move) => /[+#]/.test(m.san)

export const pacifist: Bot = {
  id: 'pacifist', name: 'Pacifist',
  blurb: 'Never captures or gives check unless the rules leave no choice.',
  async choose(ctx) {
    const { lines } = await all(ctx, 500)
    const c = board(ctx.pos)
    const moves = new Map(legalMoves(c).map((m) => [toUci(m), m]))
    const harm = (l: Line) => {
      const m = moves.get(l.uci)!
      return (m.san.includes('#') ? 1000 : 0) + (m.captured ? VALUE[m.captured] * 10 : 0) + (isCheck(m) ? 5 : 0)
    }
    const least = Math.min(...lines.map(harm))
    const pick = lines.find((l) => harm(l) === least)!
    return { uci: pick.uci, note: least ? 'So sorry about that' : 'Keeping the peace' }
  },
}
