import { ALL_MOVES } from '../engine'
import { after, board, findLegal, legalMoves, toUci } from '../position'
import { keyOf, quick } from './common'
import type { Bot, Ctx } from './types'

/** How the opponent may answer, likeliest first, with a weight for each. */
async function guesses(ctx: Ctx): Promise<[string, number][]> {
  const { lines } = await ctx.search(ctx.pos, { ms: 180, multipv: ALL_MOVES })
  const top = lines[0]?.score ?? 0
  const odds = new Map(lines.map((l) => [l.uci, Math.exp(Math.max(l.score - top, -3000) / 50)]))
  const people = await ctx.human?.(board(ctx.pos).fen(), 1400).catch(() => null)
  if (people) for (const [uci, p] of people) odds.set(uci, (odds.get(uci) ?? 0) * 0.3 + p * 3)
  return [...odds].sort((a, b) => b[1] - a[1]).slice(0, 4)
}

/** The move that holds up best whatever comes. Being cancelled costs a little, a blunder costs a lot. */
async function commit(ctx: Ctx): Promise<string | null> {
  const replies = (await guesses(ctx)).map(([uci, weight]) => {
    const pos = after(ctx.pos, uci)
    return { pos, weight, legal: new Set(legalMoves(board(pos)).map(toUci)) }
  }).filter((r) => r.legal.size)
  const tries = new Set<string>()
  for (const r of replies) for (const l of (await ctx.search(r.pos, { ms: 50, multipv: 3 })).lines) tries.add(l.uci)
  const worth = new Map([...tries].map((u) => [u, 0]))
  for (const r of replies) {
    const only = [...tries].filter((u) => r.legal.has(u))
    const { lines } = await ctx.search(r.pos, { ms: 50, multipv: only.length, only })
    const score = new Map(lines.map((l) => [l.uci, l.score]))
    for (const u of tries) worth.set(u, worth.get(u)! + r.weight * (score.has(u) ? Math.max(score.get(u)! - lines[0].score, -900) : -60))
  }
  return tries.size ? [...worth].reduce((a, b) => (b[1] > a[1] ? b : a))[0] : null
}

export const premove: Bot = {
  id: 'premove', name: 'Premove Fish', option: 'level',
  studiesPeople: true,
  blurb: 'Commits to its next move before you have made yours. If the move is legal, it has to play it.',
  async prepare(ctx) {
    const key = keyOf(ctx.pos)
    if (ctx.mem.lock?.key === key) return 'Premove locked in'
    ctx.mem.lock = { key, uci: await commit(ctx) }
    return 'Premove locked in'
  },
  async choose(ctx) {
    const lock = ctx.mem.lock
    const mine = lock?.key === keyOf({ moves: ctx.pos.moves.slice(0, -1) }) && ctx.pos.moves.length > 0
    if (mine && lock.uci && findLegal(board(ctx.pos), lock.uci)) return { uci: lock.uci, note: 'Premoved' }
    return { uci: await quick(ctx, mine ? 80 : 400), note: mine ? 'Premove cancelled, had to think' : 'Ready to premove' }
  },
}
