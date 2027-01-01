import { all, sample } from './common'
import { berserk } from './berserk'
import { brilliant } from './brilliant'
import { draw } from './draw'
import { drunk } from './drunk'
import { greedy } from './greedy'
import { maia } from './maia'
import { mirror } from './mirror'
import { pacifist } from './pacifist'
import { premove } from './premove'
import { stockfish } from './stockfish'
import { tricky } from './tricky'
import { worst } from './worst'
import type { Bot } from './types'

export { MAX_STRENGTH, strengthElo } from './common'
export { LEVELS, weaken } from './level'

/** The first move of a game is drawn from every reasonable one, so games don't repeat. */
function varied(bot: Bot): Bot {
  return {
    ...bot,
    async choose(ctx) {
      if (ctx.pos.moves.length > 1 || ctx.mem.lock) return bot.choose(ctx)
      const { lines } = await all(ctx, 250)
      const top = lines[0].score
      const pick = sample(lines.filter((l) => l.score > top - 60), (l) => Math.exp((l.score - top) / 25), ctx.rng)
      return { uci: pick.uci, note: 'Settling in' }
    },
  }
}

export const BOTS: Bot[] = [
  varied(stockfish), maia, varied(brilliant), varied(tricky), varied(premove), worst,
  varied(draw), varied(berserk), varied(pacifist), varied(greedy), mirror, varied(drunk),
]
export const botById = (id: string) => BOTS.find((b) => b.id === id)
