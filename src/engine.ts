import type { Pos } from './position'

export interface Line {
  uci: string
  /** Centipawns for the side to move. Mates sit near ±30000. */
  score: number
  /** The score at a very shallow depth: how the move looks at a glance. */
  glance: number
  pv: string[]
}
export interface Result { best: string; lines: Line[]; depth: number }
export interface SearchOpts { ms: number; multipv?: number; elo?: number; /** Search only these moves. */ only?: string[] }
export interface Transport { post(cmd: string): void; listen(cb: (line: string) => void): void }

export const ALL_MOVES = 250
export const MATE = 29000
const GLANCE_DEPTH = 3

export class Aborted extends Error { override name = 'Aborted' }

export function parseInfo(line: string) {
  const m = line.match(/ depth (\d+) .*?multipv (\d+) score (cp|mate) (-?\d+)( \w+bound)?.* pv (.+)$/)
  if (!m || m[5]) return null
  const n = Number(m[4])
  const score = m[3] === 'cp' ? n : n > 0 ? 30000 - n * 10 : -30000 - n * 10
  return { depth: +m[1], rank: +m[2], score, pv: m[6].trim().split(' ') }
}

type Info = NonNullable<ReturnType<typeof parseInfo>>

export class Engine {
  private tail: Promise<unknown> = Promise.resolve()
  private onLine: (l: string) => void = () => {}
  private ready: Promise<void>

  /** `nodesPerMs` swaps time budgets for node budgets, which makes tests repeatable. */
  constructor(private t: Transport, private nodesPerMs?: number) {
    t.listen((l) => this.onLine(l))
    this.ready = new Promise((ok) => {
      this.onLine = (l) => l.startsWith('uciok') && ok()
      t.post('uci')
    })
  }

  search(pos: Pos, opts: SearchOpts, signal?: AbortSignal): Promise<Result> {
    const run = this.tail.then(() => this.ready).then(() => this.run(pos, opts, signal))
    this.tail = run.catch(() => {})
    return run
  }

  private run(pos: Pos, { ms, multipv = 1, elo, only }: SearchOpts, signal?: AbortSignal): Promise<Result> {
    if (signal?.aborted) return Promise.reject(new Aborted())
    return new Promise((ok, fail) => {
      const blocks: Info[][] = []
      const stop = () => this.t.post('stop')
      signal?.addEventListener('abort', stop)
      this.onLine = (l) => {
        if (l.startsWith('info')) {
          const i = parseInfo(l)
          if (!i) return
          if (i.rank === 1 || !blocks.length) blocks.push([])
          blocks.at(-1)!.push(i)
        } else if (l.startsWith('bestmove')) {
          this.onLine = () => {}
          signal?.removeEventListener('abort', stop)
          if (signal?.aborted) return fail(new Aborted())
          ok(collect(l.split(' ')[1], blocks))
        }
      }
      // Options persist inside Stockfish, so every search states all of them.
      this.t.post(`setoption name MultiPV value ${multipv}`)
      this.t.post(`setoption name UCI_LimitStrength value ${elo ? 'true' : 'false'}`)
      if (elo) this.t.post(`setoption name UCI_Elo value ${elo}`)
      this.t.post(`position startpos${pos.moves.length ? ' moves ' + pos.moves.join(' ') : ''}`)
      const limit = this.nodesPerMs ? `nodes ${Math.round(ms * this.nodesPerMs)}` : `movetime ${Math.round(ms)}`
      // `searchmoves` swallows the rest of the command, so it goes last.
      this.t.post(`go ${limit}${only ? ' searchmoves ' + only.join(' ') : ''}`)
    })
  }
}

/**
 * Stockfish prints its moves in blocks ranked 1..N. An interrupted search ends with a
 * partial block or one mixing two depths, so only blocks covering every move count.
 */
function collect(best: string, blocks: Info[][]): Result {
  const covers = (b: Info[]) => new Set(b.map((l) => l.pv[0])).size
  const full = Math.max(0, ...blocks.map(covers))
  const whole = blocks.filter((b) => b.length === full && covers(b) === full)
  const last = whole.at(-1) ?? []
  const glance = new Map((whole.filter((b) => b[0].depth <= GLANCE_DEPTH).at(-1) ?? last).map((l) => [l.pv[0], l.score]))
  const lines = last
    .map((l) => ({ uci: l.pv[0], score: l.score, glance: glance.get(l.pv[0]) ?? l.score, pv: l.pv }))
    .sort((a, b) => b.score - a.score)
  return { best, lines, depth: last[0]?.depth ?? 0 }
}

export function browserEngine(): Engine {
  const w = new Worker(`${import.meta.env.BASE_URL}engine/stockfish-19-lite-single.js`)
  return new Engine({
    post: (c) => w.postMessage(c),
    listen: (cb) => { w.onmessage = (e) => typeof e.data === 'string' && cb(e.data) },
  })
}
