import { VALUE, board, legalMoves, play, toUci } from '../../src/position'
import type { Persona } from '../run'

/** Does it take the biggest piece, and when nothing is there, does it find the next meal? */
export const persona: Persona = async ({ pos, choice, best, score, engine }) => {
  const c = board(pos), moves = legalMoves(c), m = moves.find((x) => toUci(x) === choice.uci)!
  const prey = Math.max(0, ...moves.map((x) => (x.captured ? VALUE[x.captured] : 0)))
  const loss = Math.max(0, Math.min(1000, best) - Math.min(1000, score))
  if (prey) {
    // The blurb allows only these, so loss is counted against the best of them.
    const only = moves.filter((x) => x.captured && VALUE[x.captured] === prey).map(toUci)
    const kept = m.captured && VALUE[m.captured] === prey ? 100 : 0
    if (only.length < 2) return { kept }
    const { lines } = await engine.search(pos, { ms: 2000, multipv: only.length, only })
    const at = lines.find((l) => l.uci === choice.uci)
    return { kept, tieLoss: at ? Math.min(1000, lines[0].score - at.score) : 1000 }
  }
  // Play on with best moves for both sides and see what it gets to eat.
  const { lines } = await engine.search({ moves: [...pos.moves, choice.uci] }, { ms: 1000, multipv: 3 })
  play(c, choice.uci)
  let soon = 0, net = 0
  for (const l of lines) {
    let n = 0
    const line = l.pv.slice(0, 5)
    line.forEach((u, i) => {
      const x = play(c, u)
      if (x.captured) { n += i % 2 ? VALUE[x.captured] : -VALUE[x.captured]; if (i % 2) soon++ }
    })
    line.forEach(() => c.undo())
    net += n
  }
  // What the single best answer leaves on the plate.
  const k = Math.max(1, lines.length)
  return { kept: 100, quietLoss: loss, mealsAhead: soon / k, netAhead: net / k }
}
