import type { Chess } from 'chess.js'
import { ALL_MOVES, MATE } from '../engine'
import { after, board, legalMoves, outcome, play, toUci } from '../position'
import { all, maxBy, verify } from './common'
import type { Bot } from './types'

/** Positions one move may look at, so a phone isn't kept waiting. */
const LOOKS = 25
/** Anyone who wants to win has done so by this ply. */
const STUBBORN = 60

/** A move after which every reply leads to being mated, even by someone who doesn't want to. */
function forced(c: Chess, depth: number, budget: { left: number }): string | null {
  for (const m of legalMoves(c)) {
    // Checks leave few replies, which is what makes forcing anything possible.
    if (!m.san.includes('+') || budget.left-- <= 0) continue
    c.move(m)
    const replies = legalMoves(c)
    const ok = replies.length <= 4 && !outcome(c) && replies.every((r) => {
      if (r.san.endsWith('#')) return true
      if (depth < 2) return false
      c.move(r)
      const caught = !outcome(c) && !!forced(c, depth - 1, budget)
      c.undo()
      return caught
    })
    c.undo()
    if (ok) return toUci(m)
  }
  return null
}

export const worst: Bot = {
  id: 'worst', name: 'Worstfish',
  blurb: 'Uses all its strength to find the worst move on the board.',
  async choose(ctx) {
    const c = board(ctx.pos)
    const sure = forced(c, 2, { left: LOOKS })
    if (sure) return { uci: sure, note: 'You have no choice but to win' }
    const { lines } = await all(ctx, 500)
    const peek = <T>(uci: string, look: () => T) => {
      play(c, uci)
      const v = look()
      c.undo()
      return v
    }
    // A draw is a failure to lose.
    const alive = lines.filter((l) => !peek(l.uci, () => outcome(c)))
    const few = (alive.length ? alive : lines).slice(-6)
    if (ctx.pos.moves.length > STUBBORN && few.length > 1) {
      // They keep refusing to win, so leave them the fewest ways to refuse.
      const clip = (v: number) => Math.max(-2500, Math.min(2500, v))
      const stuck: { uci: string; v: number }[] = []
      for (const { uci } of few) {
        const vs = (await ctx.search(after(ctx.pos, uci), { ms: 110, multipv: ALL_MOVES })).lines.map((r) => clip(r.score))
        stuck.push({ uci, v: (vs.at(-1) ?? 0) + 0.3 * vs.reduce((a, b) => a + b, 0) / (vs.length || 1) })
      }
      return { uci: maxBy(stuck, (s) => s.v).uci, note: 'Please just take the win' }
    }
    const low = await verify(ctx, few, 400)
    const floor = low.at(-1)!.score
    // Of equally quick mates, the one that is hardest to miss.
    const hard = (uci: string) => peek(uci, () => { const ms = c.moves(); return ms.filter((m) => m.endsWith('#')).length / ms.length })
    const pick = floor < -MATE ? maxBy(low.filter((l) => l.score === floor), (l) => hard(l.uci)) : low.at(-1)!
    return { uci: pick.uci, note: floor < -MATE ? 'Getting mated, finally' : floor > 300 ? 'Accidentally winning' : 'Going badly, as planned' }
  },
}
