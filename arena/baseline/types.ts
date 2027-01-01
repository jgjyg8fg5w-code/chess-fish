import type { Pos } from '../../src/position'
import type { Result, SearchOpts } from '../../src/engine'

export interface Ctx {
  pos: Pos
  search(pos: Pos, opts: SearchOpts): Promise<Result>
  policy(fen: string, rating: number): Promise<[string, number][]>
  strength: number
  rating: number
  rng(): number
  /** Per-player memory that lives as long as the game. */
  mem: { lock?: { key: string; uci: string | null } }
}
/** `tell` replaces `note` when a person is playing, so the bot doesn't give itself away. */
export interface Choice { uci: string; note: string; tell?: string }
export interface Bot {
  id: string
  name: string
  blurb: string
  option?: 'strength' | 'rating' | 'level'
  choose(ctx: Ctx): Promise<Choice>
  /** Runs while the opponent is to move. `ctx.pos` has the opponent to move. */
  prepare?(ctx: Ctx): Promise<string>
}
