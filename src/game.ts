import type { Chess, Color } from 'chess.js'
import { botById, weaken } from './bots'
import type { Bot, Ctx } from './bots/types'
import { Aborted, type Engine } from './engine'
import { VALUE, board, findLegal, legalMoves, outcome, play, toUci, turnOf, type Outcome, type Pos } from './position'

export interface Player { bot: string | null; strength: number; rating: number; level: number }
export interface Setup { w: Player; b: Player }
export interface Saved { setup: Setup; moves: string[] }
export const SPEEDS = { Slow: 2400, Normal: 1100, Fast: 250 } as const
export type Speed = keyof typeof SPEEDS

type Policy = Ctx['policy']
/** `human` gives Maia's view to other bots, when Maia happens to be loaded. */
export interface Extras { human?: () => Ctx['human'] }

export class Game {
  pos: Pos
  chess: Chess
  result: Outcome | null = null
  notes: Record<Color, string> = { w: '', b: '' }
  thinking = false
  paused = false
  error = ''
  speed: Speed = 'Normal'
  /** White's view in centipawns after each ply, where known. */
  evals: (number | undefined)[] = []
  onChange: () => void = () => {}

  private evalOn = false
  private ac = new AbortController()
  private mem: Record<Color, Ctx['mem']> = { w: {}, b: {} }
  private prep: Promise<void> | null = null
  private seed: number

  constructor(readonly setup: Setup, private engine: Engine, private policy: Policy, moves: string[] = [],
    private rng: () => number = Math.random, private sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms)), private extras: Extras = {}) {
    this.pos = { moves: [...moves] }
    this.chess = board(this.pos)
    this.result = outcome(this.chess)
    this.seed = Math.floor(rng() * 1e9)
  }

  get watching() { return !!(this.setup.w.bot && this.setup.b.bot) }
  get humanToMove() { return !this.result && !this.setup[turnOf(this.pos)].bot }
  get saved(): Saved { return { setup: this.setup, moves: this.pos.moves } }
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
      if (this.result || this.paused) return this.onChange()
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
    if (this.watching) this.paused = true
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
