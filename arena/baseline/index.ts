import type { Chess, Move } from 'chess.js'
import { ALL_MOVES, MATE, type Line } from '../../src/engine'
import { PIECE_NAME, VALUE, after, board, findLegal, kingSquare, legalMoves, outcome, play, sacrifice, toUci } from '../../src/position'
import type { Bot, Ctx } from './types'

export const MAX_STRENGTH = 20
/** Stockfish's own rating limiter covers 1320 to 3190; the top step removes it. */
export const strengthElo = (s: number) => (s >= MAX_STRENGTH ? undefined : 1320 + (s - 1) * 100)

const maxBy = <T>(xs: T[], f: (x: T) => number) => xs.reduce((a, b) => (f(b) > f(a) ? b : a))
const all = (ctx: Ctx, ms: number) => ctx.search(ctx.pos, { ms, multipv: ALL_MOVES })
const quick = async (ctx: Ctx, ms: number) => (await ctx.search(ctx.pos, { ms })).best

/** Moves that don't spoil the position: close to best, and stricter when already worse. */
function sound(lines: Line[], margin: number, worst = -80): Line[] {
  const best = lines[0].score
  if (best > MATE) return lines.filter((l) => l.score > MATE)
  const floor = best < worst ? best - 50 : Math.max(best - margin, worst)
  return lines.filter((l) => l.score >= floor)
}

function sample<T>(items: T[], weight: (t: T) => number, rng: () => number): T {
  const w = items.map(weight)
  let r = rng() * w.reduce((a, b) => a + b, 0)
  for (let i = 0; i < items.length; i++) if ((r -= w[i]) <= 0) return items[i]
  return items[0]
}

const stockfish: Bot = {
  id: 'stockfish', name: 'Stockfish', option: 'strength',
  blurb: 'The strongest engine there is. Turn it down if you want a chance.',
  async choose(ctx) {
    const r = await ctx.search(ctx.pos, { ms: 700, elo: strengthElo(ctx.strength) })
    return { uci: r.best, note: r.depth ? `Searched to depth ${r.depth}` : 'Moved' }
  },
}

const maia: Bot = {
  id: 'maia', name: 'Maia', option: 'rating',
  blurb: 'Learned from real games. Plays the moves, and the mistakes, of a person at the rating you pick.',
  async choose(ctx) {
    const policy = await ctx.policy(board(ctx.pos).fen(), ctx.rating)
    // Keep the variety but drop the long tail of moves almost nobody plays.
    const likely = policy.filter(([, p], i) => i === 0 || p >= 0.03)
    const [uci, p] = sample(likely, (m) => m[1], ctx.rng)
    return { uci, note: `A ${Math.max(1, Math.round(p * 100))}% move at ${ctx.rating}` }
  },
}

const brilliant: Bot = {
  id: 'brilliant', name: 'Brilliant Fish', option: 'level',
  blurb: 'Gives up material whenever it can get away with it.',
  async choose(ctx) {
    const { lines } = await all(ctx, 1000)
    const fen = board(ctx.pos).fen()
    const offers = sound(lines, 180, -130)
      .map((l) => ({ l, sac: sacrifice(fen, l.uci) }))
      .filter((o) => o.sac >= 1)
    if (!offers.length) return { uci: lines[0].uci, note: 'Looking for a sacrifice' }
    const pick = maxBy(offers, (o) => Math.min(o.sac, 9) * 35 + o.l.score)
    return { uci: pick.l.uci, note: pick.sac >= 2 ? '!! Material on offer' : 'Offering a pawn' }
  },
}

/** How much the opponent is expected to lose by playing what looks good at a glance. */
export function trapValue(replies: Line[]): number {
  if (replies.length < 2) return 0
  const best = replies[0].score
  const top = Math.max(...replies.map((r) => r.glance))
  let sum = 0, lost = 0
  for (const r of replies) {
    const p = Math.exp(Math.max(-3000, r.glance - top) / 60)
    sum += p
    lost += p * Math.min(best - r.score, 600)
  }
  return lost / sum
}

const tricky: Bot = {
  id: 'tricky', name: 'Tricky Fish', option: 'level',
  blurb: 'Picks the position where the natural reply is the losing one.',
  async choose(ctx) {
    const { lines } = await all(ctx, 500)
    if (lines[0].score > MATE) return { uci: lines[0].uci, note: 'No more tricks needed', tell: 'Looking pleased' }
    let pick = { uci: lines[0].uci, value: -Infinity, trap: 0 }
    for (const l of sound(lines, 130).slice(0, 5)) {
      const next = after(ctx.pos, l.uci)
      if (outcome(board(next))) continue
      const trap = trapValue((await ctx.search(next, { ms: 220, multipv: ALL_MOVES })).lines)
      const value = trap + l.score
      if (value > pick.value) pick = { uci: l.uci, value, trap }
    }
    return { uci: pick.uci, note: pick.trap > 60 ? 'Set a trap' : 'Nothing up its sleeve', tell: 'Up to something' }
  },
}

const keyOf = (moves: string[]) => moves.join(' ')

const premove: Bot = {
  id: 'premove', name: 'Premove Fish', option: 'level',
  blurb: 'Commits to its next move before you have made yours. If the move is legal, it has to play it.',
  async prepare(ctx) {
    const key = keyOf(ctx.pos.moves)
    if (ctx.mem.lock?.key === key) return 'Premove locked in'
    const reply = await quick(ctx, 250)
    const next = after(ctx.pos, reply)
    const uci = outcome(board(next)) ? null : (await ctx.search(next, { ms: 350 })).best
    ctx.mem.lock = { key, uci }
    return 'Premove locked in'
  },
  async choose(ctx) {
    const lock = ctx.mem.lock
    const mine = lock?.key === keyOf(ctx.pos.moves.slice(0, -1)) && ctx.pos.moves.length > 0
    if (mine && lock.uci && findLegal(board(ctx.pos), lock.uci)) return { uci: lock.uci, note: 'Premoved' }
    return { uci: await quick(ctx, mine ? 80 : 400), note: mine ? 'Premove cancelled, had to think' : 'Ready to premove' }
  },
}

const worst: Bot = {
  id: 'worst', name: 'Worstfish',
  blurb: 'Uses all its strength to find the worst move on the board.',
  async choose(ctx) {
    const { lines } = await all(ctx, 600)
    const l = lines.at(-1)!
    return { uci: l.uci, note: l.score < -MATE ? 'Getting mated, finally' : l.score > 300 ? 'Accidentally winning' : 'Going badly, as planned' }
  },
}

const draw: Bot = {
  id: 'draw', name: 'Drawfish', option: 'level',
  blurb: 'Wants exactly nothing. Steers every position to dead level.',
  async choose(ctx) {
    const { lines } = await all(ctx, 700)
    const level = Math.min(...lines.map((l) => Math.abs(l.score)))
    const c = board(ctx.pos)
    // Among equally level moves, trade something off.
    const pick = maxBy(lines.filter((l) => Math.abs(l.score) <= level + 12),
      (l) => (findLegal(c, l.uci)?.captured ? 100 : 0) - Math.abs(l.score))
    return { uci: pick.uci, note: Math.abs(pick.score) < 30 ? 'Perfectly level' : pick.score > 0 ? 'Uncomfortably ahead' : 'Fighting for a draw' }
  },
}

function aggression(c: Chess, m: Move): number {
  const foe = m.color === 'w' ? 'b' : 'w'
  const k = kingSquare(c, foe)
  const dist = (s: string) => Math.max(Math.abs(s.charCodeAt(0) - k.charCodeAt(0)), Math.abs(+s[1] - +k[1]))
  let v = m.piece === 'k' ? -60 : (dist(m.from) - dist(m.to)) * 14
  const next = play(c, toUci(m))
  if (c.inCheck()) v += 80
  for (let f = -1; f <= 1; f++) for (let r = -1; r <= 1; r++) {
    const file = String.fromCharCode(k.charCodeAt(0) + f), rank = +k[1] + r
    if (file >= 'a' && file <= 'h' && rank >= 1 && rank <= 8)
      v += 12 * c.attackers(`${file}${rank}` as typeof next.to, m.color).length
  }
  c.undo()
  return v
}

const berserk: Bot = {
  id: 'berserk', name: 'Berserker', option: 'level',
  blurb: 'Everything goes at your king. Defence is someone else’s problem.',
  async choose(ctx) {
    const { lines } = await all(ctx, 600)
    if (lines[0].score > MATE) return { uci: lines[0].uci, note: 'Found your king' }
    const c = board(ctx.pos)
    const pick = maxBy(lines.filter((l) => l.score >= lines[0].score - 220), (l) =>
      aggression(c, findLegal(c, l.uci)!) + (l.score - lines[0].score) * 0.4)
    play(c, pick.uci)
    return { uci: pick.uci, note: c.inCheck() ? 'Check!' : 'Closing in' }
  },
}

const isCheck = (m: Move) => /[+#]/.test(m.san)

const pacifist: Bot = {
  id: 'pacifist', name: 'Pacifist',
  blurb: 'Never captures or gives check unless the rules leave no choice.',
  async choose(ctx) {
    const { lines } = await all(ctx, 500)
    const c = board(ctx.pos)
    const moves = new Map(legalMoves(c).map((m) => [toUci(m), m]))
    const harm = (l: Line) => {
      const m = moves.get(l.uci)!
      return (m.san.includes('#') ? 1000 : 0) + (m.captured ? VALUE[m.captured] * 10 : 0) + (isCheck(m) ? 5 : 0)
    }
    const least = Math.min(...lines.map(harm))
    const pick = lines.find((l) => harm(l) === least)!
    return { uci: pick.uci, note: least ? 'So sorry about that' : 'Keeping the peace' }
  },
}

const greedy: Bot = {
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

export const mirrored = (uci: string) => uci[0] + (9 - +uci[1]) + uci[2] + (9 - +uci[3]) + uci.slice(4)

const mirror: Bot = {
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

const drunk: Bot = {
  id: 'drunk', name: 'Drunk Fish',
  blurb: 'Starts sharp and has a drink every few moves. Survive the opening.',
  async choose(ctx) {
    const { lines } = await all(ctx, 500)
    const n = Math.floor(ctx.pos.moves.length / 2)
    const blur = 5 + n * n * 0.35
    const top = lines[0].score
    const pick = sample(lines, (l) => Math.exp(Math.max(l.score - top, -3000) / blur), ctx.rng)
    const drinks = Math.floor(n / 4)
    return { uci: pick.uci, note: drinks ? `${drinks} drink${drinks > 1 ? 's' : ''} in` : 'Stone-cold sober' }
  },
}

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

export const LEVELS = ['Gentle', 'Club', 'Full']
/** Below full strength a bot misjudges each move by about this much, in centipawns. */
const BLUR = [230, 90, 0]
const LEVEL_ELO = [1320, 1700, undefined]

/** Makes a bot fallible without touching its personality. */
export function weaken(search: Ctx['search'], level: number, rng: () => number): Ctx['search'] {
  if (!BLUR[level]) return search
  const gauss = () => Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng())
  return async (pos, opts) => {
    if ((opts.multipv ?? 1) === 1) return search(pos, { ...opts, elo: LEVEL_ELO[level] })
    const r = await search(pos, opts)
    const lines = r.lines
      .map((l) => (Math.abs(l.score) > MATE ? l : { ...l, score: l.score + gauss() * BLUR[level] }))
      .sort((a, b) => b.score - a.score)
    return { ...r, lines }
  }
}

export const BOTS: Bot[] = [
  varied(stockfish), maia, varied(brilliant), varied(tricky), varied(premove), worst,
  varied(draw), varied(berserk), varied(pacifist), varied(greedy), mirror, varied(drunk),
]
export const botById = (id: string) => BOTS.find((b) => b.id === id)
