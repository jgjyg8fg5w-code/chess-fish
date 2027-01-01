import type { Chess, Color, Move, PieceSymbol, Square } from 'chess.js'
import { MATE, type Line, type Result, type SearchOpts } from './engine'
import { PIECE_NAME, VALUE, after, board, findLegal, legalMoves, outcome, play, toUci, type Pos } from './position'

export type Search = (pos: Pos, opts: SearchOpts) => Promise<Result>
/** `reply` is the opponent's move that punishes the slip, drawn as an arrow. Empty when the slip ended the game. */
export interface Slip { text: string; reply: string }
export interface Hint { uci: string; why: string }
/** `ply` is the position to jump to: the number of moves played by then. */
export interface Highlight { title: string; text: string; ply: number }

/** One line on how each piece moves. */
export const TIPS: Record<PieceSymbol, string> = {
  p: 'Pawns step forward, but take one square diagonally.',
  n: 'Knights jump in an L: two squares one way, then one to the side.',
  b: 'Bishops slide diagonally, so they never change colour.',
  r: 'Rooks slide in straight lines, as far as the way is clear.',
  q: 'The queen slides any way she likes: straight or diagonal.',
  k: 'The king moves one square at a time, and never into danger.',
}

// Counting captures. chess.js writes out notation for every move, which is far too slow here.

type Grid = ({ type: PieceSymbol; color: Color } | null)[]
const RAYS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]
const JUMPS = [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]]
const other = (c: Color): Color => (c === 'w' ? 'b' : 'w')
const at = (s: string) => (8 - +s[1]) * 8 + s.charCodeAt(0) - 97
const square = (i: number) => ('abcdefgh'[i & 7] + (8 - (i >> 3))) as Square
const grid = (c: Chess): Grid => c.board().flat()
const on = (x: number, y: number) => x >= 0 && x < 8 && y >= 0 && y < 8
const kingOf = (g: Grid, side: Color) => g.findIndex((p) => p?.type === 'k' && p.color === side)

function attackers(g: Grid, sq: number, by: Color): number[] {
  const x = sq & 7, y = sq >> 3, out: number[] = []
  for (const [dx, dy] of JUMPS) {
    const i = (y + dy) * 8 + x + dx
    if (on(x + dx, y + dy) && g[i]?.type === 'n' && g[i]!.color === by) out.push(i)
  }
  for (const [dx, dy] of RAYS) for (let n = 1; on(x + dx * n, y + dy * n); n++) {
    const i = (y + dy * n) * 8 + x + dx * n, p = g[i]
    if (!p) continue
    const slant = dx * dy !== 0
    if (p.color === by && (p.type === 'q' || p.type === (slant ? 'b' : 'r')
      || (n === 1 && (p.type === 'k' || (p.type === 'p' && slant && dy === (by === 'w' ? 1 : -1)))))) out.push(i)
    break
  }
  return out
}

interface Take { gain: number; /** Nothing can take back. */ free: boolean }
/** What `by` wins by capturing on `sq`. `checks` are checks to overlook, for when it isn't really their turn. */
function take(g: Grid, sq: number, by: Color, checks: number[] = [], top = true): Take | null {
  let best: Take | null = null
  for (const a of attackers(g, sq, by).sort((a, b) => VALUE[g[a]!.type] - VALUE[g[b]!.type])) {
    const next = g.slice(), promotes = g[a]!.type === 'p' && (sq < 8 || sq > 55)
    next[a] = null
    next[sq] = promotes ? { type: 'q', color: by } : g[a]
    if (attackers(next, kingOf(next, by), other(by)).some((i) => !checks.includes(i))) continue
    const back = take(next, sq, other(by), checks, false)
    const gain = VALUE[g[sq]!.type] + (promotes ? 8 : 0) - Math.max(0, back?.gain ?? 0)
    if (!best || gain > best.gain) best = { gain, free: !back }
    if (!top) break
  }
  return best
}

const checksOn = (g: Grid, side: Color) => attackers(g, kingOf(g, side), other(side))
function weak(g: Grid, side: Color, checks: number[]): number[] {
  return g.flatMap((p, i) => {
    if (p?.color !== side || p.type === 'k') return []
    const t = take(g, i, other(side), checks)
    return t && t.gain > 0 && (p.type !== 'p' || t.free) ? [i] : []
  })
}
const anyTurn = (g: Grid, side: Color) => weak(g, side, [...checksOn(g, 'w'), ...checksOn(g, 'b')])

/** This side's pieces that could be won right now. Instant, no engine. */
export function danger(c: Chess, side: Color): Square[] {
  const g = grid(c)
  return weak(g, side, c.turn() === side ? checksOn(g, side) : []).map(square)
}

const worth = (g: Grid, side: Color) => g.reduce((s, p) => s + (p && p.type !== 'k' ? (p.color === side ? 1 : -1) * VALUE[p.type] : 0), 0)
const won = (m: Move) => (m.captured ? VALUE[m.captured] : 0) + (m.promotion ? VALUE[m.promotion] - 1 : 0)
const a = (p: PieceSymbol) => `a ${PIECE_NAME[p]}`

// Slips

const MATE_IN = (n: number) => 30000 - n * 10
/** In centipawns: the least a slip costs, and where a game is as good as won or lost. */
const COST = 200, DECIDED = 600, DOOMED = 1000

/** Words for what `reply` wins after `m`, or null if it isn't plain material. `c` stands after `m`. */
function loses(c: Chess, was: Grid, m: Move, { uci, pv }: Line): string | null {
  const me = m.color, r = findLegal(c, uci)
  if (!r || (!r.captured && !r.promotion)) return null
  const start = worth(was, me)
  play(c, uci)
  const back = take(grid(c), at(r.to), me)
  let net = won(r) - Math.max(0, back?.gain ?? 0) - won(m)
  // The engine's own line has to agree once the captures are over.
  let i = 1
  for (; i < Math.min(pv.length, 8); i++) {
    const next = findLegal(c, pv[i])
    if (!next || (i > 1 && !next.captured && !next.promotion)) break
    play(c, pv[i])
  }
  net = Math.min(net, start - worth(grid(c), me))
  while (i--) c.undo()
  if (net < 2) return null
  if (!r.captured || (r.promotion && VALUE[r.captured] < 5)) return back ? null : `That lets their pawn become ${a(r.promotion!)}.`
  const mine = `your ${PIECE_NAME[r.captured]} on ${square(at(r.to))}`, Mine = mine.replace('y', 'Y')
  if (r.captured === 'p') return null
  if (r.to === m.to && m.captured) return `${Mine} can be taken, and it only won ${a(m.captured)}.`
  if (r.to !== m.to && weak(was, me, checksOn(was, me)).includes(at(r.to)))
    return back ? `${Mine} was under attack, and ${a(r.piece)} can still take it.` : `${Mine} was under attack, and it’s still free to take.`
  if (!back) return r.to === m.to ? `${Mine} can be taken for free.` : `That leaves ${mine} free to take.`
  if (VALUE[r.piece] < VALUE[r.captured]) return `That lets ${a(r.piece)} take ${mine}.`
  return `That leaves ${mine} without enough protection.`
}

function mates(c: Chess, { uci, score }: Line): string | null {
  if (score < MATE_IN(2)) return null
  const r = findLegal(c, uci)!
  return score >= MATE_IN(1) ? `That lets their ${PIECE_NAME[r.piece]} give checkmate on ${r.to}.` : 'That lets them force checkmate in two moves.'
}

/** Did this move throw something away that a beginner would want back? Null when it's fine. */
export async function slip(search: Search, before: Pos, uci: string): Promise<Slip | null> {
  const c = board(before), was = grid(c), m = play(c, uci)
  const best = async (ms: number) => { const { lines: [l], best } = await search(before, { ms }); return best === uci || !l ? null : l.score }
  if (outcome(c)) {
    const text = c.isStalemate() ? 'That’s stalemate: they have no legal move, so it’s a draw.'
      : c.isThreefoldRepetition() ? 'That repeats the position a third time, so it’s a draw.' : ''
    return text && ((await best(150)) ?? 0) >= COST ? { text, reply: '' } : null
  }
  const { lines } = await search(after(before, uci), { ms: 170, multipv: 3 })
  if (!lines.length || lines[0].score <= -DECIDED) return null
  const mate = mates(c, lines[0])
  const found = mate ? [{ l: lines[0], text: mate }] : lines.flatMap((l) => { const text = loses(c, was, m, l); return text ? [{ l, text }] : [] })
  if (!found.length) return null
  const b = await best(180)
  // Against a fish, a queen down isn't over yet, so checkmate next move is always worth a word.
  if (b === null || b < -(mate && lines[0].score >= MATE_IN(1) ? DOOMED : DECIDED)) return null
  const hit = found.find(({ l }) => b + l.score >= COST)
  return hit ? { text: hit.text, reply: hit.l.uci } : null
}

// Hints

const MIDDLE = ['d4', 'e4', 'd5', 'e5']
const HOMES: Partial<Record<PieceSymbol, string>> = { n: 'bg', b: 'cf' }
const central = (i: number) => -Math.max(Math.abs((i & 7) - 3.5), Math.abs((i >> 3) - 3.5))

/** How many squares a piece reaches. */
const reach = (g: Grid, sq: number) => g.filter((p, i) => p?.color !== g[sq]!.color && attackers(g, i, g[sq]!.color).includes(sq)).length

function isPassed(g: Grid, sq: number): boolean {
  const { color } = g[sq]!, x = sq & 7, y = sq >> 3
  return !g.some((p, i) => p?.type === 'p' && p.color !== color && Math.abs((i & 7) - x) < 2 && (color === 'w' ? i >> 3 < y : i >> 3 > y))
}

/** Why a move is good, easiest reasons first. Every line here must be true of the board. */
function reason(c: Chess, was: Grid, { uci, score }: Line, ply: number): [rank: number, why: string] {
  const last = c.history({ verbose: true }).at(-1), inCheck = c.isCheck(), m = play(c, uci), now = grid(c)
  c.undo()
  const me = m.color, foe = other(me), to = at(m.to), from = at(m.from), name = PIECE_NAME[m.piece], my = `Your ${name}`
  const castles = m.isKingsideCastle() || m.isQueensideCastle()
  if (m.san.endsWith('#')) return [0, `${my} can give checkmate.`]
  if (score >= MATE) return [1, `${my} can start a checkmate they can’t stop.`]
  const back = take(now, to, foe)
  const net = won(m) - Math.max(0, back?.gain ?? 0)
  if (inCheck) return [2, checksOn(was, me).includes(to) ? `${my} can take the piece giving check.`
    : m.piece === 'k' ? 'You’re in check, and your king has a way out.' : `You’re in check, and your ${name} can ${m.captured ? 'stop' : 'block'} it.`]
  if (m.captured && last?.captured && last.to === m.to && net >= 0) return [3, `${my} can take back.`]
  if (m.promotion === 'q' && !back) return [3, 'Your pawn can become a queen.']
  if (m.captured && !back) return [m.captured === 'p' ? 6 : 3, `${my} can take ${a(m.captured)} for free.`]
  if (m.captured && net > 0) return [4, VALUE[m.captured] > VALUE[m.piece] ? `${my} can take something worth more than itself.` : `${my} can win a trade.`]
  const hurt = anyTurn(was, me).sort((i, j) => VALUE[was[j]!.type] - VALUE[was[i]!.type]), still = anyTurn(now, me)
  const top = hurt[0]
  if (top !== undefined && was[top]!.type !== 'p' && !still.some((i) => VALUE[now[i]!.type] >= VALUE[was[top]!.type])) {
    if (top === from) return [5, `${my} is under attack, and it has somewhere safer to go.`]
    const them = PIECE_NAME[was[top]!.type]
    return [5, attackers(was, top, foe).includes(to) ? `${my} can take a piece that attacks your ${them}.` : `Your ${them} is in danger, and your ${name} can help.`]
  }
  if (castles) return [7, 'Your king could use a safer spot.']
  const safe = !still.includes(to)
  if (HOMES[m.piece]?.includes(m.from[0]) && m.from[1] === (me === 'w' ? '1' : '8') && ply < 30 && !m.captured)
    return [8, `${my} is still at home. Bring it into the game.`]
  if (ply < 16 && m.piece === 'p' && !m.captured && MIDDLE.includes(m.to)) return [8, 'A pawn in the middle gives your other pieces room.']
  if (m.san.endsWith('+') && safe) return [9, `${my} can give a safe check.`]
  const old = anyTurn(was, foe)
  const prey = anyTurn(now, foe).filter((i) => !old.includes(i) && now[i]!.type !== 'p' && attackers(now, i, me).includes(to))
    .sort((i, j) => VALUE[now[j]!.type] - VALUE[now[i]!.type])[0]
  if (prey !== undefined && safe && !m.captured)
    return [10, now[prey]!.type === m.piece ? `${my} can offer a trade.` : `${my} can threaten their ${PIECE_NAME[now[prey]!.type]}.`]
  if (m.captured && net === 0) return [11, `${my} can make an even trade.`]
  const bishop = { d: 'c', e: 'f' }[m.from[0]]
  if (ply < 20 && m.piece === 'p' && !m.captured && /[27]/.test(m.from[1]) && bishop && was[at(bishop + (me === 'w' ? 1 : 8))]?.type === 'b')
    return [11, 'This pawn can open a path for your bishop.']
  if (m.piece === 'p' && isPassed(now, to)) return [11, 'This pawn can get closer to becoming a queen.']
  if (m.piece === 'k' && central(to) > central(from) && was.filter((p) => p && p.type !== 'p').length <= 6)
    return [12, 'With few pieces left, your king can join in.']
  if (!m.captured && safe && 'nbrq'.includes(m.piece) && reach(now, to) > reach(was, from) + 1) return [13, `${my} can reach more squares from a better spot.`]
  return [14, `${my} has a useful move here.`]
}

/** A good move for the side to move, with a reason in plain words. */
export async function hint(search: Search, pos: Pos): Promise<Hint> {
  const c = board(pos), legal = legalMoves(c)
  const mate = legal.find((m) => m.san.endsWith('#'))
  if (mate) return { uci: toUci(mate), why: `Your ${PIECE_NAME[mate.piece]} can give checkmate.` }
  if (legal.length === 1) return { uci: toUci(legal[0]), why: 'This is the only move you have.' }
  const { best, lines } = await search(pos, { ms: 400, multipv: 6 })
  if (!lines.length) return { uci: best, why: `Your ${PIECE_NAME[c.get(best.slice(0, 2) as Square)!.type]} has a useful move here.` }
  const top = lines[0].score, was = grid(c)
  const slack = Math.abs(top) >= MATE ? 0 : Math.min(150, 30 + Math.abs(top) / 10)
  const [[, why, l]] = lines.filter((l) => top - l.score <= slack)
    .map((l) => [...reason(c, was, l, pos.moves.length), l] as const).sort((x, y) => x[0] - y[0])
  return { uci: l.uci, why }
}

// Endings

/** How the game ended, explained to someone new. Empty when `outcome()` already says enough. */
export function ending(c: Chess, me: Color): string {
  const g = grid(c), lead = worth(g, me), mine = c.turn() === me
  if (c.isCheckmate()) {
    const by = checksOn(g, c.turn()).map((i) => `${PIECE_NAME[g[i]!.type]} on ${square(i)}`)
    const verb = by.length > 1 ? 'attack' : 'attacks'
    return mine ? `Their ${by.join(' and ')} ${verb} your king, and there’s no way to save it.` : `Your ${by.join(' and ')} ${verb} their king, and there’s no way to save it.`
  }
  if (c.isStalemate()) {
    if (mine) return `You had no legal move but weren’t in check, so it’s a draw.${lead <= -3 ? ' A lucky escape.' : ''}`
    return `They had no legal move but weren’t in check, so it’s a draw.${lead >= 3 ? ' That win got away.' : ''}`
  }
  if (c.isThreefoldRepetition()) return 'The same position came up three times, so it’s a draw.'
  if (c.isInsufficientMaterial()) return 'Neither side has enough pieces left to give checkmate, so it’s a draw.'
  if (c.isDrawByFiftyMoves()) return 'Fifty moves each with nothing taken and no pawn moved make a draw.'
  return ''
}

// Highlights

const chance = (cp: number) => 1 / (1 + Math.exp(-cp / 300))
/** The least change in winning chances worth showing. */
const SWING = 0.15

interface Ply { m: Move; was: Grid }
const went = (m: Move) => m.isKingsideCastle() || m.isQueensideCastle() ? 'castled' : m.captured ? `took on ${m.to}` : `went to ${m.to}`

function better(c: Chess, was: Grid, m: Move): string {
  const now = (play(c, toUci(m)), grid(c))
  c.undo()
  const name = PIECE_NAME[m.piece]
  if (m.san.endsWith('#')) return `Your ${name} had checkmate here, on ${m.to}.`
  if (m.isKingsideCastle() || m.isQueensideCastle()) return 'Castling was stronger here.'
  if (m.promotion) return `Your pawn could have become ${a(m.promotion)} on ${m.to}.`
  if (m.captured && !take(now, at(m.to), other(m.color))) return `Your ${name} could have taken the ${PIECE_NAME[m.captured]} on ${m.to} for free.`
  if (m.captured) return `Taking the ${PIECE_NAME[m.captured]} on ${m.to} with your ${name} was stronger here.`
  if (anyTurn(was, m.color).includes(at(m.from)) && !anyTurn(now, m.color).includes(at(m.to))) return `Moving your ${name} to ${m.to} would have kept it safe.`
  return `Moving your ${name} from ${m.from} to ${m.to} was stronger here.`
}

/** What a costly move did. `text` may already name the piece that moved. */
function blame(m: Move, text: string | null): string {
  const piece = `our ${PIECE_NAME[m.piece]} on ${m.to}`
  if (text?.startsWith('Y' + piece)) return text
  return `Your ${PIECE_NAME[m.piece]} ${went(m)}. ${text?.replace('y' + piece, 'it') ?? 'From here the game got harder.'}`
}

/** The most enjoyable thing the person did, found on the board alone. */
function shine(plies: Ply[], turns: number[], chances: Map<number, number>, me: Color): (Highlight & { at: number })[] {
  const title = 'Your best moment', out: (Highlight & { at: number; size: number })[] = []
  const end = plies.at(-1)!.was
  turns.forEach((i) => {
    const { m } = plies[i], name = PIECE_NAME[m.piece], ply = i + 1
    const add = (size: number, text: string) => out.push({ title, text, ply, at: i, size })
    if (m.san.endsWith('#')) return add(7, m.promotion ? `Your pawn became ${a(m.promotion)} on ${m.to}, and that was checkmate.` : `Your ${name} gave checkmate on ${m.to}.`)
    if (chances.get(i + 2)! < chances.get(i)! - 0.05) return
    const gained = worth(plies[i + 2]?.was ?? end, me) - worth(plies[Math.max(0, i - 1)].was, me)
    if (m.promotion && gained >= 5) return add(6, `Your pawn made it all the way and became ${a(m.promotion)}.`)
    if (!m.captured || gained < 2 || VALUE[m.captured] < 3) return
    const taken = `their ${PIECE_NAME[m.captured]} on ${m.to}`
    const answered = plies[i + 1]?.m.to === m.to
    if (!answered) add(VALUE[m.captured], `Your ${name} won ${taken}.`)
    else if (VALUE[m.captured] > VALUE[m.piece]) add(VALUE[m.captured] - VALUE[m.piece], `You gave ${a(m.piece)} and got ${taken}.`)
  })
  return out.sort((x, y) => y.size - x.size)
}

/** At most three moments worth another look, kindest first. */
export async function highlights(search: Search, moves: string[], me: Color): Promise<Highlight[]> {
  const c = board({ moves: [] }), plies: Ply[] = moves.map((uci) => ({ was: grid(c), m: play(c, uci) }))
  const n = moves.length, o = outcome(c)
  if (!o || n < 2) return []
  const final = c.isCheckmate() ? (c.turn() === me ? 0 : 1) : 0.5
  const upTo = (i: number): Pos => ({ moves: moves.slice(0, i) })
  const turns = plies.flatMap(({ m }, i) => (m.color === me ? [i] : []))

  // The person's chances at each of their turns. Falls are their own doing, rises the opponent's.
  const chances = new Map<number, number>([[n, final], [n + 1, final]])
  const ms = Math.max(4, Math.min(40, 1100 / turns.length))
  const look = async (i: number, ms: number) => {
    const { lines: [l] } = await search(upTo(i), { ms })
    return l ? chance(l.score) : chances.get(i) ?? chances.get(i - 2) ?? 0.5
  }
  for (const i of turns) chances.set(i, await look(i, ms))
  const change = (i: number) => chances.get(i + 2)! - chances.get(i)!
  const out: Highlight[] = []

  const best = shine(plies, turns, chances, me)[0]
  if (best) out.push({ title: best.title, text: best.text, ply: best.ply })
  else {
    const peak = turns.reduce((x, i) => (chances.get(i)! > chances.get(x)! ? i : x), turns[0])
    const castle = turns.find((i) => i < 24 && went(plies[i].m) === 'castled')
    if (chances.get(peak)! > 0.7 && (await look(peak, 150)) > 0.65)
      out.push({ title: 'Your best moment', text: 'You were ahead here.', ply: peak })
    else if (castle !== undefined) out.push({ title: 'Your best moment', text: 'You castled early and tucked your king away.', ply: castle + 1 })
  }

  // Look properly at the person's biggest falls until one holds up, and can be explained if possible.
  let fall: { i: number; size: number; text: string | null; best: Move } | null = null
  for (const i of turns.filter((i) => change(i) <= -SWING).sort((x, y) => change(x) - change(y)).slice(0, 2)) {
    const here = board(upTo(i)), { was, m } = plies[i]
    const { best: top, lines: [b] } = await search(upTo(i), { ms: 250 })
    const move = findLegal(here, top)
    if (!b || !move || top === moves[i]) continue
    play(here, moves[i])
    const over = i === n - 1
    const lines = over ? [] : (await search(upTo(i + 1), { ms: 170, multipv: 2 })).lines
    const size = chance(b.score) - (over ? final : chance(-(lines[0]?.score ?? 0)))
    if (size < SWING) continue
    const text = over ? (here.isStalemate() ? 'That was stalemate, so the game was drawn.' : null) : lines[0] ? mates(here, lines[0]) ?? loses(here, was, m, lines[0]) : null
    if (!fall || text) fall = { i, size, text, best: move }
    if (text) break
  }
  let rise: number | undefined = turns.filter((i) => i + 2 < n && change(i) >= SWING && i + 2 !== fall?.i && !(best && Math.abs(best.at - i - 2) < 2)).sort((x, y) => change(y) - change(x))[0]
  if (rise !== undefined && (await look(rise + 2, 100)) - (await look(rise, 100)) < SWING) rise = undefined
  const title = 'The turning point'
  if (fall && (final === 0 || (final === 0.5 && (rise === undefined || fall.size > change(rise))))) {
    out.push({ title, text: blame(plies[fall.i].m, fall.text), ply: fall.i + 1 })
  } else if (rise !== undefined && final > 0) {
    const { m } = plies[rise + 1], next = plies[rise + 2].m
    const took = next.to === m.to && next.captured
    out.push({ title, ply: rise + 2, text: `Their ${PIECE_NAME[m.piece]} ${went(m)}, ${took ? `and your ${PIECE_NAME[next.piece]} took it` : 'and the game swung your way'}.` })
  }
  if (fall) {
    const { i, best } = fall
    out.push({ title: 'Next time', text: better(board(upTo(i)), plies[i].was, best), ply: i })
  }
  return out
}
