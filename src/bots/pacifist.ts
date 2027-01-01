import type { Chess, Move } from 'chess.js'
import { type Line } from '../engine'
import { PIECE_NAME, VALUE, after, board, legalMoves, play, toUci } from '../position'
import { maxBy, sound } from './common'
import type { Bot, Ctx } from './types'

const isCheck = (m: Move) => /[+#]/.test(m.san)
const harm = (m: Move) => (m.san.includes('#') ? 1000 : 0) + (m.captured ? VALUE[m.captured] * 10 : 0) + (isCheck(m) ? 5 : 0)
const clamp = (v: number) => Math.max(-1500, Math.min(1500, v))

/** It never takes back, so whatever is attacked can be eaten, guarded or not. */
function exposed(c: Chess): number {
  const foe = c.turn()
  const [a = 0, b = 0] = c.board().flat()
    .flatMap((p) => (p && p.color !== foe && p.type !== 'k' && c.isAttacked(p.square, foe) ? VALUE[p.type] : []))
    .sort((x, y) => y - x)
  return a + b / 2
}

/** The engine expects it to hit back. Look at the likely and the rude replies, and answer each one peacefully. */
async function foresee(ctx: Ctx, c: Chess, l: Line) {
  const next = after(ctx.pos, l.uci)
  const likely = (await ctx.search(next, { ms: 40, multipv: 2 })).lines.map((r) => r.uci)
  play(c, l.uci)
  const rude = c.isGameOver() ? [] : legalMoves(c).filter((m) => m.captured || isCheck(m))
    .sort((a, b) => harm(b) * 10 - VALUE[b.piece] - harm(a) * 10 + VALUE[a.piece]).slice(0, 4).map(toUci)
  const seen: number[] = []
  for (const r of new Set([...likely, ...rude])) {
    play(c, r)
    const mine = legalMoves(c), calm = mine.filter((m) => !harm(m)), mated = c.isCheckmate()
    c.undo()
    if (!mine.length) { seen.push(mated ? -1500 : 0); continue }
    const { lines } = await ctx.search(after(next, r), { ms: 20, only: (calm.length ? calm : mine).map(toUci) })
    seen.push(clamp(lines[0].score) - (calm.length ? 0 : 250))
  }
  c.undo()
  return seen.length ? Math.min(...seen) : l.score
}

export const pacifist: Bot = {
  id: 'pacifist', name: 'Pacifist',
  blurb: 'Never captures or gives check unless the rules leave no choice.',
  async choose(ctx) {
    const c = board(ctx.pos), moves = legalMoves(c)
    const least = Math.min(...moves.map(harm))
    const mild = new Map(moves.filter((m) => harm(m) === least).map((m) => [toUci(m), m]))
    const only = [...mild.keys()]
    const wide = (await ctx.search(ctx.pos, { ms: 350, multipv: only.length, only })).lines
    const safe = sound(wide, 200).slice(0, 16).map((l) => {
      play(c, l.uci)
      const s = l.score - exposed(c) * 20
      c.undo()
      return { l, s }
    }).sort((a, b) => b.s - a.s).slice(0, 4)
    const futures = []
    for (const { l, s } of safe) futures.push({ uci: l.uci, worth: safe.length > 1 ? s + await foresee(ctx, c, l) : 0 })
    const m = mild.get(maxBy(futures, (f) => f.worth).uci)!
    const spared = maxBy(moves, harm)
    return {
      uci: toUci(m),
      note: m.san.includes('#') ? 'This was never the plan'
        : m.captured ? 'So sorry about that'
        : isCheck(m) ? 'Forgive the intrusion'
        : m.promotion ? 'Promoted without incident'
        : spared.captured && spared.captured !== 'p' ? `Spared your ${PIECE_NAME[spared.captured]}`
        : 'Keeping the peace',
    }
  },
}
