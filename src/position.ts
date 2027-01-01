import { Chess, type Color, type Move, type PieceSymbol, type Square } from 'chess.js'

/** A position as the moves that led to it, so repetitions stay visible. */
export interface Pos { moves: string[] }

export const VALUE: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 }
export const PIECE_NAME: Record<PieceSymbol, string> = {
  p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king',
}

export const toUci = (m: Move) => m.from + m.to + (m.promotion ?? '')
export const play = (c: Chess, uci: string): Move =>
  c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] })

export function board(pos: Pos): Chess {
  const c = new Chess()
  for (const m of pos.moves) play(c, m)
  return c
}

export const after = (pos: Pos, uci: string): Pos => ({ moves: [...pos.moves, uci] })
export const turnOf = (pos: Pos): Color => (pos.moves.length % 2 ? 'b' : 'w')
export const legalMoves = (c: Chess) => c.moves({ verbose: true })
export const findLegal = (c: Chess, uci: string) => legalMoves(c).find((m) => toUci(m) === uci)

/** What the side to move wins by capturing on `sq`, if both sides capture sensibly. */
function exchange(c: Chess, sq: Square): number {
  const caps = legalMoves(c).filter((m) => m.to === sq && m.captured)
  if (!caps.length) return 0
  caps.sort((a, b) => VALUE[a.piece] - VALUE[b.piece])
  const m = caps[0]
  c.move(m)
  const gain = VALUE[m.captured!] - Math.max(0, exchange(c, sq))
  c.undo()
  return gain
}

/** Net material the opponent could take after `uci`, minus what `uci` itself won. */
export function sacrifice(fen: string, uci: string): number {
  const c = new Chess(fen)
  const m = play(c, uci)
  const won = (m.captured ? VALUE[m.captured] : 0) + (m.promotion ? VALUE[m.promotion] - 1 : 0)
  const targets = new Set(legalMoves(c).filter((r) => r.captured).map((r) => r.to))
  let worst = 0
  for (const sq of targets) worst = Math.max(worst, exchange(c, sq))
  return worst - won
}

export function kingSquare(c: Chess, color: Color): Square {
  return c.findPiece({ type: 'k', color })[0]
}

export interface Outcome { score: '1-0' | '0-1' | '1/2-1/2'; text: string }

export function outcome(c: Chess): Outcome | null {
  if (c.isCheckmate())
    return c.turn() === 'w'
      ? { score: '0-1', text: 'Black wins by checkmate' }
      : { score: '1-0', text: 'White wins by checkmate' }
  const draw = (why: string): Outcome => ({ score: '1/2-1/2', text: `Draw by ${why}` })
  if (c.isStalemate()) return draw('stalemate')
  if (c.isThreefoldRepetition()) return draw('repetition')
  if (c.isInsufficientMaterial()) return draw('insufficient material')
  if (c.isDrawByFiftyMoves()) return draw('the fifty-move rule')
  return null
}
