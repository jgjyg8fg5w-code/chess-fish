import type { Pos } from '../position'
import type { Result, SearchOpts } from '../engine'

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
export interface Choice { uci: string; note: string }
export interface Bot {
  id: string
  name: string
  blurb: string
  option?: 'strength' | 'rating'
  choose(ctx: Ctx): Promise<Choice>
  /** Runs while the opponent is to move. `ctx.pos` has the opponent to move. */
  prepare?(ctx: Ctx): Promise<string>
}
