import { Chess, type Move } from 'chess.js'
import { board, legalMoves, play, toUci, VALUE, type Pos } from '../../src/position'
import { offers as detect } from '../../src/bots/brilliant'
import type { Persona, Sample } from '../run'

const MIN = 2
const flipped = (fen: string) => { const f = fen.split(' '); f[1] = f[1] === 'w' ? 'b' : 'w'; f[3] = '-'; return new Chess(f.join(' ')) }
const takes = (c: Chess) => legalMoves(c).filter((m) => m.captured && m.captured !== 'k')
const worth = (m: Move) => (m.captured ? VALUE[m.captured] : 0) + (m.promotion ? VALUE[m.promotion] - 1 : 0)

/** Material the side to move can win by captures anywhere, when either side may stop. */
function gain(c: Chess, depth: number): number {
  if (!depth) return 0
  let top = 0
  for (const m of takes(c).sort((a, b) => worth(b) - worth(a))) {
    if (worth(m) <= top) break
    c.move(m)
    top = Math.max(top, worth(m) - gain(c, depth - 1))
    c.undo()
  }
  return top
}
/** What the side to move wins on each square, counting what it gives back anywhere. */
function loot(c: Chess): Map<string, number> {
  const got = new Map<string, number>()
  for (const m of takes(c)) {
    c.move(m)
    got.set(m.to, Math.max(got.get(m.to) ?? 0, worth(m) - gain(c, 3)))
    c.undo()
  }
  return got
}

/** `fresh` is material put on offer by this move; `left` was already hanging and still is. */
export function offer(fen: string, uci: string, before = loot(flipped(fen))) {
  const c = new Chess(fen)
  const m = play(c, uci)
  let fresh = 0, left = 0
  for (const [sq, v] of loot(c)) {
    const was = before.get(sq === m.to ? m.from : sq) ?? 0
    fresh = Math.max(fresh, v - was - worth(m))
    left = Math.max(left, Math.min(v, was) - worth(m))
  }
  return { fresh, left }
}

const cap = (v: number) => Math.max(-1000, Math.min(1000, v))
export const isSound = (best: number, score: number) => cap(best) - cap(score) <= 50 && score >= -80

/** Every new, sound piece offer on the board, by the judge. */
const found = new Map<string, Promise<string[]>>()
async function available({ pos, best, engine, judge }: Pick<Sample, 'pos' | 'best' | 'engine' | 'judge'>) {
  // The bot's own detector is far quicker than `offer`, and the two agree.
  const c = board(pos), big = detect(c.fen(), legalMoves(c).map(toUci))
  const offers = [...big].filter(([, o]) => o.size >= MIN).map(([u]) => u)
  if (!offers.length) return []
  const { lines } = await engine.search(pos, { ms: 200 * Math.min(6, offers.length), multipv: offers.length, only: offers })
  const good: string[] = []
  for (const l of lines.filter((l) => cap(best) - cap(l.score) < 160).slice(0, 6)) if (isSound(best, await judge(pos, l.uci))) good.push(l.uci)
  return good
}

export async function classify(s: Pick<Sample, 'pos' | 'best' | 'score' | 'judge'>, uci: string, note: string) {
  const { fresh, left } = offer(board(s.pos).fen(), uci)
  const big = fresh >= MIN, loss = cap(s.best) - cap(s.score), sac = big && isSound(s.best, s.score), flash = big && !sac && s.score >= 400
  let bait = NaN
  if (sac) {
    const next: Pos = { moves: [...s.pos.moves, uci] }, c = board(next)
    const grabs = takes(c).filter((m) => VALUE[m.captured!] >= MIN)
    const held = await s.judge(next)
    let taken = -Infinity
    for (const g of grabs) if (offerTaken(c, g)) taken = Math.max(taken, await s.judge(next, toUci(g)))
    bait = taken < cap(held) - 60 || taken < -250 ? 100 : 0
  }
  const pc = (b: boolean) => (b ? 100 : 0)
  return {
    sac: pc(sac), flash: pc(flash), badSac: pc(big && !sac && !flash && loss > 100), bait,
    pawn: pc(fresh === 1 && loss <= 50), badPawn: pc(fresh === 1 && loss > 100 && s.score < 400),
    stale: pc(!big && left >= MIN), falseBang: note.includes('!!') ? pc(!sac && !flash) : NaN, bang: pc(note.includes('!!')),
  }
}
/** Does this capture win material on its face? */
function offerTaken(c: Chess, m: Move) { c.move(m); const v = worth(m) - gain(c, 3); c.undo(); return v >= MIN }

export const persona: Persona = async (s) => {
  const key = s.pos.moves.join(' ')
  if (!found.has(key)) found.set(key, available(s))
  const ok = await found.get(key)!
  return { ...(await classify(s, s.choice.uci, s.choice.note)), avail: ok.length ? 100 : 0, recall: ok.length ? (ok.includes(s.choice.uci) ? 100 : 0) : NaN }
}
