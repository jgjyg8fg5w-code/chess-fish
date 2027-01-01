import { VALUE, board, legalMoves, play, toUci } from '../../src/position'
import type { Persona } from '../run'

const violent = (san: string) => /[x+#]/.test(san)

/** Is it harmless, is it the best harmless move, and can it stay harmless next time? */
export const persona: Persona = async ({ pos, choice, score, engine }) => {
  const c = board(pos), moves = legalMoves(c)
  const calm = moves.filter((m) => !violent(m.san)).map(toUci)
  const kept = !calm.length || calm.includes(choice.uci) ? 100 : 0
  const out: Record<string, number> = { kept }
  if (calm.length) {
    const { lines } = await engine.search(pos, { ms: 2000, only: calm })
    out.calmLoss = Math.max(0, Math.min(1000, lines[0].score) - Math.min(1000, score))
  }
  const me = c.turn()
  play(c, choice.uci)
  // It never takes back, so anything attacked can simply be eaten, guarded or not.
  const risk = c.board().flat().filter((s) => s && s.color === me && s.type !== 'k' && c.isAttacked(s.square, c.turn())).map((s) => VALUE[s!.type]).sort((a, b) => b - a)
  out.topAtRisk = risk[0] ?? 0
  out.allAtRisk = risk.reduce((a, b) => a + b, 0)
  const replies = c.moves()
  let trapped = 0
  for (const r of replies) {
    c.move(r)
    const mine = c.moves()
    if (mine.length && mine.every(violent)) trapped++
    c.undo()
  }
  out['trapped%'] = replies.length ? (100 * trapped) / replies.length : 0
  return out
}
