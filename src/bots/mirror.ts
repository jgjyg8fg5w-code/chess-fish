import type { Chess, Square } from 'chess.js'
import { MATE, type Line } from '../engine'
import { after, board, findLegal, play } from '../position'
import { all, maxBy, sample, sound, verify } from './common'
import type { Bot, Ctx } from './types'

const flip = (sq: string) => sq[0] + (9 - +sq[1])
export const mirrored = (uci: string) => flip(uci) + flip(uci.slice(2)) + uci.slice(4)

/** How many pieces face their own reflection. */
const likeness = (c: Chess) => c.board().flat().filter((p) => {
  const twin = p && c.get(flip(p.square) as Square)
  return twin && twin.type === p.type && twin.color !== p.color
}).length

/** Copying is off only when it allows mate next move or costs about a queen, and something else doesn't. */
async function ruinous(ctx: Ctx, copy: string): Promise<Line[] | null> {
  const reply = (await ctx.search(after(ctx.pos, copy), { ms: 120 })).lines[0]
  if (!reply || reply.score < 300) return null
  const mated = reply.score > MATE && reply.pv.length === 1
  const { lines } = await all(ctx, 300)
  const best = lines[0].score
  return (mated ? best > -MATE : best + Math.min(reply.score, 1500) > 550) ? lines : null
}

export const mirror: Bot = {
  id: 'mirror', name: 'Mirror Fish', option: 'level',
  blurb: 'Copies your last move on its own side of the board, unless that loses on the spot.',
  async choose(ctx) {
    const last = ctx.pos.moves.at(-1)
    if (!last) return { uci: sample(['e2e4', 'd2d4', 'c2c4', 'g1f3'], () => 1, ctx.rng), note: 'Your turn to lead' }
    const c = board(ctx.pos), copy = mirrored(last), legal = findLegal(c, copy)
    const ruin = legal && await ruinous(ctx, copy)
    if (legal && !ruin) return { uci: copy, note: legal.captured ? 'An eye for an eye' : 'Same to you' }

    const wide = (ruin ?? (await all(ctx, 300)).lines).filter((l) => !ruin || l.uci !== copy)
    const ok = sound(await verify(ctx, sound(wide, 60).slice(0, 6), 250), 35)
    const now = likeness(c)
    const gain = (l: Line) => { play(c, l.uci); const n = likeness(c) - now; c.undo(); return n }
    const pick = maxBy(ok, (l) => l.score + gain(l) * 10)
    return { uci: pick.uci, note: ruin ? 'Not copying that one' : gain(pick) > 0 ? 'Couldn’t copy that. Close enough' : 'Couldn’t copy that' }
  },
}
