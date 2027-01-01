import { after, board, outcome, type Pos } from '../../src/position'
import { mean } from '../lib'
import type { Persona } from '../run'

const cap = (v: number) => Math.max(-1000, Math.min(1000, v))
const RATINGS = [1200, 1500]

/** What people would lose with their reply, in centipawns, and how often they blunder 200 or more. */
async function replies(next: Pos, judge: (pos: Pos, uci?: string) => Promise<number>, human: (fen: string, rating: number) => Promise<[string, number][]>) {
  const fen = board(next).fen()
  const all = await Promise.all(RATINGS.map((r) => human(fen, r)))
  const likely = all.map((ps) => { let seen = 0; return ps.filter(([, p], i) => { const keep = i < 7 && seen < 0.92; seen += p; return keep }) })
  const scores = new Map<string, number>()
  for (const [u] of likely.flat()) if (!scores.has(u)) scores.set(u, cap(await judge(next, u)))
  const best = Math.max(cap(await judge(next)), ...scores.values())
  return likely.map((ps) => {
    const sum = ps.reduce((s, p) => s + p[1], 0)
    const avg = (f: (loss: number) => number) => ps.reduce((s, [u, p]) => s + p * f(best - scores.get(u)!), 0) / sum
    return { trap: avg((l) => l), falls: avg((l) => (l >= 200 ? 100 : 0)) }
  })
}

/** `net` is what the opponent is expected to give back, less what the move itself gave away. */
export const persona: Persona = async ({ pos, choice, best, score, judge, human }): Promise<Record<string, number>> => {
  const next = after(pos, choice.uci)
  if (outcome(board(next))) return {}
  const got = await replies(next, judge, human)
  const trap = mean(got.map((g) => g.trap))
  return {
    trap1200: got[0].trap, trap1500: got[1].trap, falls: mean(got.map((g) => g.falls)),
    net: trap - Math.max(0, cap(best) - cap(score)),
  }
}
