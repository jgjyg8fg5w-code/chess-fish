import { type Line } from '../engine'
import { PIECE_NAME, VALUE, board, findLegal } from '../position'
import { all, maxBy } from './common'
import type { Bot } from './types'

export const greedy: Bot = {
  id: 'greedy', name: 'Greedy Fish',
  blurb: 'If it can be taken, it will be taken. Biggest piece first.',
  async choose(ctx) {
    const { lines } = await all(ctx, 400)
    const c = board(ctx.pos)
    const loot = (l: Line) => {
      const m = findLegal(c, l.uci)!
      return (m.captured ? VALUE[m.captured] : 0) + (m.promotion ? VALUE[m.promotion] - 1 : 0)
    }
    const pick = maxBy(lines, loot)
    const took = findLegal(c, pick.uci)!.captured
    return { uci: pick.uci, note: took ? `Ate a ${PIECE_NAME[took]}` : loot(pick) ? 'Wanted a bigger piece' : 'Still hungry' }
  },
}
