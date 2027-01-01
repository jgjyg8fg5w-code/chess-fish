// Input and output format of Maia-3, following CSSLab's maia-platform-frontend.
import { Chess } from 'chess.js'
import { legalMoves, toUci } from '../position'
import moveIndex from './moves.json'

const INDEX = moveIndex as Record<string, number>
const PIECES = 'PNBRQKpnbrqk'

const mirrorSquare = (s: string) => s[0] + (9 - Number(s[1]))
const mirror = (uci: string) => mirrorSquare(uci.slice(0, 2)) + mirrorSquare(uci.slice(2, 4)) + uci.slice(4)
const swapCase = (s: string) =>
  [...s].map((c) => (c === c.toUpperCase() ? c.toLowerCase() : c.toUpperCase())).join('')

/** 64 squares x 12 pieces, always seen as if the side to move were White. */
export function encode(fen: string): Float32Array {
  const [placement, turn] = fen.split(' ')
  let rows = placement.split('/')
  if (turn === 'b') rows = rows.reverse().map(swapCase)
  const out = new Float32Array(64 * 12)
  rows.forEach((row, r) => {
    let file = 0
    for (const ch of row) {
      const p = PIECES.indexOf(ch)
      if (p < 0) file += Number(ch)
      else out[((7 - r) * 8 + file++) * 12 + p] = 1
    }
  })
  return out
}

/** Probability of each legal move, most likely first. */
export function decode(fen: string, logits: ArrayLike<number>): [string, number][] {
  const c = new Chess(fen)
  const flip = c.turn() === 'b'
  const raw = legalMoves(c).map((m): [string, number] => {
    const uci = toUci(m)
    return [uci, logits[INDEX[flip ? mirror(uci) : uci]] ?? -1e9]
  })
  const top = Math.max(...raw.map((r) => r[1]))
  const exp = raw.map(([u, l]): [string, number] => [u, Math.exp(l - top)])
  const sum = exp.reduce((a, e) => a + e[1], 0)
  return exp.map(([u, e]): [string, number] => [u, e / sum]).sort((a, b) => b[1] - a[1])
}
