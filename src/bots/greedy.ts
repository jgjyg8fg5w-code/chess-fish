import type { Chess } from 'chess.js'
import { MATE, type Line } from '../engine'
import { PIECE_NAME, VALUE, after, board, legalMoves, play, toUci } from '../position'
import { all, maxBy, sound, verify } from './common'
import type { Bot, Ctx } from './types'

/** The biggest thing on the plate, and every way to eat it. */
function plate(c: Chess) {
  const food = c.isGameOver() ? [] : legalMoves(c).filter((m) => m.captured)
  const size = Math.max(0, ...food.map((m) => VALUE[m.captured!]))
  return { size, ways: food.filter((m) => VALUE[m.captured!] === size) }
}
type Plate = ReturnType<typeof plate>

const HUNGER = 14

/**
 * Next turn it will have to eat the biggest thing in reach, good or bad, which the engine
 * doesn't know. So look at the likely answers and price the meal each one leaves.
 */
async function foresee(ctx: Ctx, c: Chess, l: Line) {
  const next = after(ctx.pos, l.uci)
  const { lines } = Math.abs(l.score) > MATE ? { lines: [] } : await ctx.search(next, { ms: 50, multipv: 3 })
  let worth = l.score, hope: Plate | undefined
  const seen: number[] = []
  play(c, l.uci)
  for (const r of lines.filter((r) => r.score > lines[0].score - 120)) {
    play(c, r.uci)
    const p = plate(c)
    c.undo()
    let v = -r.score
    if (p.size) {
      v = (await ctx.search(after(next, r.uci), { ms: 25, only: p.ways.map(toUci) })).lines[0].score
      if (v > l.score - 80) { v += p.size * HUNGER; if (!hope || p.size > hope.size) hope = p }
    }
    seen.push(Math.max(-1500, Math.min(1500, v)))
  }
  c.undo()
  if (seen.length) worth = (l.score + Math.min(...seen) + seen.reduce((a, b) => a + b) / seen.length) / 3
  return { uci: l.uci, worth, hope }
}

export const greedy: Bot = {
  id: 'greedy', name: 'Greedy Fish',
  blurb: 'If it can be taken, it will be taken. Biggest piece first.',
  async choose(ctx) {
    const c = board(ctx.pos)
    const { ways } = plate(c)
    const took = ways[0]?.captured
    const ate = { note: took ? `Ate a ${PIECE_NAME[took]}` : '' }
    if (ways.length === 1) return { uci: toUci(ways[0]), ...ate }

    let lines: Line[]
    if (took) lines = (await ctx.search(ctx.pos, { ms: 300, multipv: ways.length, only: ways.map(toUci) })).lines
    else {
      const wide = (await all(ctx, 400)).lines
      const crown = wide.find((l) => l.uci[4] === 'q')
      if (crown && wide[0].score < MATE && crown.score > wide[0].score - 300) return { uci: crown.uci, note: 'Wanted a bigger piece' }
      // What each move would threaten to eat if the opponent just passed.
      const bait = (l: Line) => {
        play(c, l.uci)
        let size = 0
        if (!c.isCheck()) { c.setTurn(ctx.pos.moves.length % 2 ? 'b' : 'w'); size = plate(c).size; c.undo() }
        c.undo()
        return size
      }
      const ok = sound(wide, 70).slice(0, 12).map((l) => ({ l, lure: l.score + bait(l) * 8 }))
      lines = await verify(ctx, ok.sort((a, b) => b.lure - a.lure).slice(0, 5).map((o) => o.l), 200)
      lines = sound(lines, 70)
    }
    const futures = []
    for (const l of lines.slice(0, 4)) futures.push(await foresee(ctx, c, l))
    const pick = maxBy(futures, (f) => f.worth)
    if (took) return { uci: pick.uci, ...ate }
    const target = pick.hope?.ways[0].captured
    return { uci: pick.uci, note: target ? `Smells a ${PIECE_NAME[target]}` : 'Still hungry', tell: 'Still hungry' }
  },
}
