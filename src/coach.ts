import type { Chess, Color, PieceSymbol, Square } from 'chess.js'
import type { Result, SearchOpts } from './engine'
import type { Pos } from './position'

export type Search = (pos: Pos, opts: SearchOpts) => Promise<Result>
/** `reply` is the opponent's move that punishes the slip, drawn as an arrow. */
export interface Slip { text: string; reply: string }
export interface Hint { uci: string; why: string }
/** `ply` is the position to jump to: the number of moves played by then. */
export interface Highlight { title: string; text: string; ply: number }

/** One line on how each piece moves. */
export const TIPS: Record<PieceSymbol, string> = { p: '', n: '', b: '', r: '', q: '', k: '' }

/** Did this move throw something away that a beginner would want back? Null when it's fine. */
export async function slip(_search: Search, _before: Pos, _uci: string): Promise<Slip | null> { return null }

/** A good move for the side to move, with a reason in plain words. */
export async function hint(search: Search, pos: Pos): Promise<Hint> {
  return { uci: (await search(pos, { ms: 300 })).best, why: '' }
}

/** This side's pieces that could be won right now. Instant, no engine. */
export function danger(_c: Chess, _side: Color): Square[] { return [] }

/** How the game ended, explained to someone new. Empty when `outcome()` already says enough. */
export function ending(_c: Chess, _me: Color): string { return '' }

/** At most three moments worth another look, kindest first. */
export async function highlights(_search: Search, _moves: string[], _me: Color): Promise<Highlight[]> { return [] }
