import type { Chess, Color } from 'chess.js'
import { LEVELS, botById, weaken } from './bots'
import type { Bot, Ctx } from './bots/types'
import type { Search, Slip } from './coach'
import { Aborted, type Engine } from './engine'
import { VALUE, board, findLegal, legalMoves, outcome, play, toUci, turnOf, type Outcome, type Pos } from './position'

export interface Player { bot: string | null; strength: number; rating: number; level: number }
export interface Setup { w: Player; b: Player }
/** `lock` keeps a bot to the move it committed to before the game was closed. */
export interface Saved { setup: Setup; moves: string[]; helped?: boolean; lock?: Ctx['mem']['lock'] }
export const SPEEDS = { Slow: 2400, Normal: 1100, Fast: 250 } as const
export type Speed = keyof typeof SPEEDS

/** Whether beating this player counts as Club or better: 1 and up does. */
export function rankOf(p: Player): number {
  const option = p.bot && botById(p.bot)?.option
  return option === 'level' ? p.level - LEVELS.indexOf('Club') + 1 : option === 'rating' ? +(p.rating >= 1500) : option === 'strength' ? +(p.strength >= 4) : 1
}

type Policy = Ctx['policy']
/** `human` gives Maia's view to other bots, when Maia happens to be loaded. */
export interface Extras {
  human?: () => Ctx['human']
  /** The helping hand: looks at each move a person makes before the bot answers it. */
  slip?: (search: Search, before: Pos, uci: string) => Promise<Slip | null>
  saved?: Partial<Saved>
}
/** A check that takes longer than this is dropped, so it can't hold up the game. */
const PATIENCE = 4000

export class Game {
  pos: Pos
  chess: Chess
  result: Outcome | null = null
  notes: Record<Color, string> = { w: '', b: '' }
  thinking = false
  paused = false
  /** The person's last move threw something away. The bot waits for `takeBack` or `keep`. */
  slip: Slip | null = null
  /** Whether this game has had a hint or a take-back. */
  helped: boolean
  error = ''
  speed: Speed = 'Normal'
  /** White's view in centipawns after each ply, where known. */
  evals: (number | undefined)[] = []
  onChange: () => void = () => {}
  /** The game has finished and the engine is free. */
  onEnd: () => void = () => {}

  private evalOn = false
  private ac = new AbortController()
  private mem: Record<Color, Ctx['mem']> = { w: {}, b: {} }
  private prep: Promise<void> | null = null
  private seed: number
  /** The position whose last move has been looked at. */
  private vetted = ''

  constructor(readonly setup: Setup, private engine: Engine, private policy: Policy, moves: string[] = [],
    private rng: () => number = Math.random, private sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms)), private extras: Extras = {}) {
    this.pos = { moves: [...moves] }
    this.chess = board(this.pos)
    this.result = outcome(this.chess)
    this.seed = Math.floor(rng() * 1e9)
    this.helped = extras.saved?.helped ?? false
    if (extras.saved?.lock) this.mem[setup.w.bot ? 'w' : 'b'].lock = extras.saved.lock
  }

  get watching() { return !!(this.setup.w.bot && this.setup.b.bot) }
  get humanToMove() { return !this.result && !this.setup[turnOf(this.pos)].bot }
  get saved(): Saved {
    const lock = this.watching ? undefined : this.mem[this.setup.w.bot ? 'w' : 'b'].lock
    return { setup: this.setup, moves: this.pos.moves, helped: this.helped, lock }
  }
  private bot(c: Color): Bot | undefined { const id = this.setup[c].bot; return id ? botById(id) : undefined }

  private ctx(c: Color, signal: AbortSignal): Ctx {
    const scale = this.watching && this.speed === 'Fast' ? 0.45 : 1
    const search: Ctx['search'] = (p, o) => this.engine.search(p, { ...o, ms: o.ms * scale }, signal)
    const { level } = this.setup[c]
    return {
      pos: this.pos, mem: this.mem[c], rng: this.rng, policy: this.policy, human: this.extras.human?.(),
      strength: this.setup[c].strength, rating: this.setup[c].rating,
      search: this.bot(c)?.option === 'level' ? weaken(search, level ?? 1, c, this.seed) : search,
    }
  }

  /** Drops whatever is being calculated and continues from the current position. */
  async run(): Promise<void> {
    this.ac.abort()
    const ac = (this.ac = new AbortController())
    this.error = ''
    this.prep = null
    try {
      await this.loop(ac.signal)
    } catch (e) {
      if (ac.signal.aborted || e instanceof Aborted) return
      this.error = e instanceof Error ? e.message : String(e)
      this.thinking = false
      this.onChange()
    }
  }

  stop() { this.ac.abort(); this.thinking = false }

  private async loop(signal: AbortSignal) {
    for (;;) {
      this.thinking = false
      this.evaluate(signal)
      if (this.result || this.paused || this.slip) {
        this.onChange()
        if (this.result) this.onEnd()
        return
      }
      const c = turnOf(this.pos), foe: Color = c === 'w' ? 'b' : 'w'
      const bot = this.bot(c), waiting = this.bot(foe)
      // A bot that plans ahead commits now, before the other side has a move to show.
      if (waiting?.prepare) {
        this.prep = waiting.prepare(this.ctx(foe, signal)).then((note) => {
          if (!signal.aborted) { this.notes[foe] = note; this.onChange() }
        })
        this.prep.catch(() => {})
      }
      if (!bot) return this.onChange()
      this.thinking = true
      this.onChange()
      await this.prep
      const started = performance.now()
      if (!waiting) {
        if (await this.slipped(signal)) continue
        if ((this.result = outcome(this.chess))) continue
      }
      const choice = await bot.choose(this.ctx(c, signal))
      const instant = choice.note === 'Premoved' && !this.watching
      const delay = (instant ? 120 : this.watching ? SPEEDS[this.speed] : 500) - (performance.now() - started)
      if (delay > 0) await this.sleep(delay)
      if (signal.aborted) throw new Aborted()
      if (!findLegal(this.chess, choice.uci)) throw new Error(`${bot.name} got confused`)
      this.notes[c] = this.watching ? choice.note : choice.tell ?? choice.note
      this.push(choice.uci)
      this.prep = null
    }
  }

  /** Looks at the person's move once. Trouble with the check counts as a fine move. */
  private async slipped(signal: AbortSignal): Promise<boolean> {
    const { moves } = this.pos, key = moves.join(' ')
    if (!this.extras.slip || !moves.length || this.vetted === key) return false
    const ac = new AbortController(), stop = () => ac.abort()
    signal.addEventListener('abort', stop)
    let timer: ReturnType<typeof setTimeout> | undefined
    const late = new Promise<null>((ok) => {
      ac.signal.addEventListener('abort', () => ok(null))
      timer = setTimeout(stop, PATIENCE)
    })
    const look = async () => this.extras.slip!((p, o) => this.engine.search(p, o, ac.signal), { moves: moves.slice(0, -1) }, moves.at(-1)!)
    const found = await Promise.race([look().catch(() => null), late])
    clearTimeout(timer)
    signal.removeEventListener('abort', stop)
    if (signal.aborted) throw new Aborted()
    this.vetted = key
    this.slip = found
    return !!found
  }

  /** Lets the slip stand, and the bot answer it. */
  keep() {
    if (!this.slip) return
    this.slip = null
    void this.run()
  }
  /** Returns to the position before the slip. Whatever the bot committed to there still stands. */
  takeBack() { if (this.slip) this.undo() }

  /** Asks the coach something about this position. Null if it can't say, or the game has moved on. */
  async ask<T>(question: (search: Search) => Promise<T>): Promise<T | null> {
    const at = this.pos, { signal } = this.ac
    try {
      const answer = await question((p, o) => this.engine.search(p, o, signal))
      return at === this.pos && !signal.aborted ? answer : null
    } catch { return null }
  }

  private push(uci: string) {
    play(this.chess, uci)
    this.pos = { moves: [...this.pos.moves, uci] }
    this.result = outcome(this.chess)
  }

  /** A human move. Keeps any commitment already being made by the opponent. */
  move(uci: string): boolean {
    if (!this.humanToMove || !findLegal(this.chess, uci)) return false
    const prep = this.prep
    this.push(uci)
    // A draw might be a slip too, so it isn't final until the check is done.
    if (this.extras.slip && this.result?.score === '1/2-1/2') this.result = null
    this.onChange()
    const ac = this.ac
    void (async () => {
      await prep?.catch(() => {})
      if (ac === this.ac && !ac.signal.aborted) await this.run()
    })()
    return true
  }

  undo() {
    const n = this.pos.moves.length
    if (!n) return
    // Against a bot, go back to the person's own last turn.
    const back = this.watching ? 1 : this.humanToMove || (this.result && this.setup[turnOf(this.pos)].bot === null) ? 2 : 1
    this.pos = { moves: this.pos.moves.slice(0, Math.max(0, n - back)) }
    this.chess = board(this.pos)
    this.result = null
    this.evals.length = Math.min(this.evals.length, this.pos.moves.length + 1)
    this.notes = { w: '', b: '' }
    this.slip = null
    this.vetted = ''
    if (this.watching) this.paused = true
    else this.helped = true
    void this.run()
  }

  /** The move a bot has already committed to. Only for spectators. */
  get commitment(): string | null {
    const lock = this.mem[turnOf(this.pos) === 'w' ? 'b' : 'w'].lock
    return this.watching && !this.result && lock?.key === this.pos.moves.join(' ') ? lock.uci : null
  }

  /** Who is ahead in material, from White's side, in pawns. */
  get material(): number {
    let v = 0
    for (const p of this.chess.board().flat()) if (p && p.type !== 'k') v += p.color === 'w' ? VALUE[p.type] : -VALUE[p.type]
    return v
  }

  setPaused(p: boolean) { this.paused = p; void this.run() }

  setEval(on: boolean) { this.evalOn = on; if (on) this.evaluate(this.ac.signal) }

  private evaluate(signal: AbortSignal) {
    const ply = this.pos.moves.length
    if (!this.evalOn || this.evals[ply] !== undefined) return
    const sign = turnOf(this.pos) === 'w' ? 1 : -1
    if (this.result) {
      this.evals[ply] = this.chess.isCheckmate() ? -30000 * sign : 0
      return
    }
    this.engine.search(this.pos, { ms: 120 }, signal).then(({ lines }) => {
      if (signal.aborted || !lines.length) return
      this.evals[ply] = lines[0].score * sign
      this.onChange()
    }, () => {})
  }

  dests(): Map<string, string[]> {
    const d = new Map<string, string[]>()
    if (this.humanToMove) for (const m of legalMoves(this.chess)) d.set(m.from, [...(d.get(m.from) ?? []), m.to])
    return d
  }
  needsPromotion(from: string, to: string) {
    return legalMoves(this.chess).some((m) => m.promotion && toUci(m).startsWith(from + to))
  }

  pgn(date = new Date()): string {
    const c = board(this.pos)
    const name = (p: Player) => {
      const b = p.bot && botById(p.bot)
      return !b ? 'You' : b.option === 'rating' ? `${b.name} ${p.rating}` : b.name
    }
    c.setHeader('Event', 'Chess Fish')
    c.setHeader('Date', `${date.getFullYear()}.${String(date.getMonth() + 1).padStart(2, '0')}.${String(date.getDate()).padStart(2, '0')}`)
    c.setHeader('White', name(this.setup.w))
    c.setHeader('Black', name(this.setup.b))
    c.setHeader('Result', this.result?.score ?? '*')
    return c.pgn()
  }
}
