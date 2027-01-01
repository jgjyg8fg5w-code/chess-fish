import type { PieceSymbol } from 'chess.js'
import { MATE, type Line } from '../engine'
import { after, board, VALUE } from '../position'
import { all, maxBy, verify } from './common'
import type { Bot, Choice, Ctx } from './types'

/** 64 squares from a8, `P` for White and `p` for Black, as in FEN. chess.js is far too slow for this. */
type Squares = string[]
const STEPS: Record<string, number[][]> = {
  n: [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]],
  b: [[1, 1], [1, -1], [-1, 1], [-1, -1]],
  r: [[1, 0], [-1, 0], [0, 1], [0, -1]],
}
STEPS.q = STEPS.k = [...STEPS.b, ...STEPS.r]
const isWhite = (p: string) => p < 'a'
const worth = (p: string) => VALUE[p.toLowerCase() as PieceSymbol] ?? 0
const index = (sq: string) => (8 - Number(sq[1])) * 8 + sq.charCodeAt(0) - 97

/** Calls `hit` for every enemy piece that the piece on `from` attacks. */
function targets(b: Squares, from: number, hit: (to: number) => void) {
  const p = b[from], t = p.toLowerCase(), white = isWhite(p)
  for (const [dx, dy] of t === 'p' ? [[1, white ? -1 : 1], [-1, white ? -1 : 1]] : STEPS[t]) {
    let x = (from & 7) + dx, y = (from >> 3) + dy
    while (x >= 0 && x < 8 && y >= 0 && y < 8) {
      const to = y * 8 + x
      if (b[to]) { if (isWhite(b[to]) !== white) hit(to); break }
      if (t === 'p' || t === 'n' || t === 'k') break
      x += dx; y += dy
    }
  }
}
function inCheck(b: Squares, white: boolean): boolean {
  const king = b.indexOf(white ? 'K' : 'k')
  let yes = false
  for (let i = 0; i < 64 && !yes; i++) if (b[i] && isWhite(b[i]) !== white) targets(b, i, (to) => { if (to === king) yes = true })
  return yes
}
interface Take { to: number; won: number; next: Squares }
function takes(b: Squares, white: boolean): Take[] {
  const out: Take[] = []
  for (let i = 0; i < 64; i++) if (b[i] && isWhite(b[i]) === white) targets(b, i, (to) => {
    if (worth(b[to]) === VALUE.k) return
    const next = b.slice(), queens = worth(b[i]) === 1 && (to < 8 || to > 55)
    next[to] = queens ? (white ? 'Q' : 'q') : b[i]
    next[i] = ''
    if (!inCheck(next, white)) out.push({ to, won: worth(b[to]) + (queens ? 8 : 0), next })
  })
  return out.sort((a, b) => b.won - a.won)
}
/** What a side can win by capturing, when either side may stop or capture back anywhere. */
function loot(b: Squares, white: boolean, depth = 3): number {
  let top = 0
  if (depth) for (const t of takes(b, white)) {
    if (t.won <= top) break
    top = Math.max(top, t.won - loot(t.next, !white, depth - 1))
  }
  return top
}
/** The same for each square. */
function hanging(b: Squares, white: boolean): Map<number, number> {
  const got = new Map<number, number>()
  for (const t of takes(b, white)) got.set(t.to, Math.max(got.get(t.to) ?? 0, t.won - loot(t.next, !white)))
  return got
}

export interface Offer { size: number; sq: string }
/** Material each move newly puts on offer, less what it wins. Pieces that hung already don't count. */
export function offers(fen: string, ucis: string[]): Map<string, Offer> {
  const [rows, turn] = fen.split(' '), white = turn === 'w'
  const b = [...rows.replace(/\//g, '').replace(/\d/g, (n) => '.'.repeat(Number(n)))].map((p) => (p === '.' ? '' : p))
  const before = hanging(b, !white), out = new Map<string, Offer>()
  for (const uci of ucis) {
    const from = index(uci), to = index(uci.slice(2)), next = b.slice(), p = b[from]
    let won = worth(b[to])
    next[to] = p
    next[from] = ''
    if (uci[4]) { next[to] = white ? uci[4].toUpperCase() : uci[4]; won += worth(uci[4]) - 1 }
    if (worth(p) === 1 && !b[to] && (from - to) % 8) { next[(from & 56) + (to & 7)] = ''; won = 1 } // en passant
    if (worth(p) === VALUE.k && Math.abs(from - to) === 2) {
      const rook = (from & 56) + (to > from ? 7 : 0)
      next[(from + to) / 2] = next[rook]
      next[rook] = ''
    }
    for (const [sq, v] of hanging(next, !white)) {
      const size = v - (before.get(sq === to ? from : sq) ?? 0) - won
      if (size >= 1 && size > (out.get(uci)?.size ?? 0)) out.set(uci, { size, sq: 'abcdefgh'[sq & 7] + (8 - (sq >> 3)) })
    }
  }
  return out
}

/** Close to the best move, or still winning easily. A forced mate may only take a little longer. */
const affordable = (score: number, best: number, margin: number) =>
  best > MATE ? score > best - 40 : score >= 500 || (score >= best - margin && score >= Math.min(-60, best - 10))

interface Look { score: number; bait: boolean }
/** A clear look from the opponent's side, and whether taking the offer is a mistake. */
async function look(ctx: Ctx, uci: string, sq: string | null, ms: number): Promise<Look> {
  const { lines } = await ctx.search(after(ctx.pos, uci), { ms, multipv: sq ? 3 : 1 })
  if (!lines.length) return { score: 30000, bait: false } // it's mate
  const taken = lines.find((l) => l.uci.slice(2, 4) === sq)
  return { score: -lines[0].score, bait: !!sq && (!taken || taken.score < lines[0].score - 60) }
}

export const brilliant: Bot = {
  id: 'brilliant', name: 'Brilliant Fish', option: 'level',
  blurb: 'Gives up material whenever it can get away with it.',
  async choose(ctx) {
    const wide = (await all(ctx, 450)).lines
    if (wide.length === 1) return { uci: wide[0].uci, note: 'No choice here' }
    const near = wide.filter((l) => l.score > wide[0].score - 350 || l.score > 400)
    const offer = offers(board(ctx.pos).fen(), near.map((l) => l.uci))
    const size = (l: Line) => offer.get(l.uci)?.size ?? 0
    const big = near.filter((l) => size(l) >= 2).slice(0, 5)
    const pawns = near.filter((l) => size(l) === 1).slice(0, 2)
    const quiet = wide.filter((l) => !offer.has(l.uci)).slice(0, 3)
    const deep = await verify(ctx, [...new Set([wide[0], ...quiet, ...big, ...pawns])], 550)
    const best = deep[0]
    const tries = deep.filter((l) => offer.has(l.uci) && affordable(l.score, best.score, size(l) >= 2 ? 120 : 40))
      .sort((a, b) => Math.min(size(b), 2) - Math.min(size(a), 2)).slice(0, 2)
    const calm = deep.find((l) => !offer.has(l.uci)) ?? best
    if (!tries.length) return { uci: calm === best ? best.uci : best.uci, note: 'Looking for a sacrifice' }
    const plain = (await look(ctx, calm.uci, null, 180)).score
    const seen: (Look & { l: Line })[] = []
    for (const l of tries) seen.push({ l, ...(await look(ctx, l.uci, offer.get(l.uci)!.sq, 200)) })
    const good = seen.filter((s) => affordable(s.score, Math.max(plain, ...seen.map((x) => x.score)), size(s.l) >= 2 ? 50 : 30))
    if (!good.length) return { uci: calm.uci, note: 'Looking for a sacrifice' }
    const pick = maxBy(good, (s) => Math.min(s.score, 600) + (size(s.l) >= 2 ? 100 : 0) + (s.bait ? 40 : 0) + Math.min(size(s.l), 9) * 3)
    return { uci: pick.l.uci, ...say(size(pick.l), pick.bait) }
  },
}

function say(size: number, bait: boolean): Omit<Choice, 'uci'> {
  if (size < 2) return { note: 'Offering a pawn' }
  return bait ? { note: '!! Best left alone', tell: 'Material on offer' } : { note: '!! Material on offer' }
}
