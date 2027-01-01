import { board, findLegal } from '../position'
import { quick, sample } from './common'
import type { Bot } from './types'

export const mirrored = (uci: string) => uci[0] + (9 - +uci[1]) + uci[2] + (9 - +uci[3]) + uci.slice(4)

export const mirror: Bot = {
  id: 'mirror', name: 'Mirror Fish', option: 'level',
  blurb: 'Copies your last move on its own side of the board for as long as it can.',
  async choose(ctx) {
    const last = ctx.pos.moves.at(-1)
    if (!last) return { uci: sample(['e2e4', 'd2d4', 'c2c4', 'g1f3'], () => 1, ctx.rng), note: 'Your turn to lead' }
    const uci = mirrored(last)
    if (findLegal(board(ctx.pos), uci)) return { uci, note: 'Same to you' }
    return { uci: await quick(ctx, 300), note: 'Couldn’t copy that' }
  },
}
