import { spawn } from 'node:child_process'
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs'
import * as ort from 'onnxruntime-web/wasm'
import { Engine, type SearchOpts } from '../src/engine'
import { decode, encode } from '../src/maia/encode'
import { weaken } from '../src/bots/level'
import type { Bot, Ctx } from '../src/bots/types'
import { board, outcome, play, turnOf, type Pos } from '../src/position'

/** A modest phone searches about this many positions per millisecond. */
export const NODES_PER_MS = 200
const JUDGE_NODES = 500_000

const kids: { kill(): void }[] = []
export const shutdown = () => kids.forEach((k) => k.kill())

export function engine(nodesPerMs = NODES_PER_MS): Engine {
  const p = spawn(process.execPath, ['node_modules/stockfish/bin/stockfish-19-lite-single.js'])
  kids.push(p)
  p.stdin.on('error', () => {})
  let buf = ''
  return new Engine({
    post: (c) => { p.stdin.write(c + '\n') },
    listen: (cb) => p.stdout.on('data', (d) => {
      const parts = (buf + d).split(/\r?\n/)
      buf = parts.pop()!
      parts.forEach(cb)
    }),
  }, nodesPerMs)
}

let session: Promise<ort.InferenceSession> | null = null
let queue: Promise<unknown> = Promise.resolve()
/** Maia: what people rated `rating` play, likeliest first. */
export function human(fen: string, rating: number): Promise<[string, number][]> {
  const run = queue.then(async () => {
    ort.env.wasm.numThreads = 1
    session ??= ort.InferenceSession.create(new Uint8Array(readFileSync('public/maia/maia3.onnx')), { graphOptimizationLevel: 'basic' })
    const one = () => new ort.Tensor('float32', [rating], [1])
    const o = await (await session).run({ tokens: new ort.Tensor('float32', encode(fen), [1, 64, 12]), elo_self: one(), elo_oppo: one() })
    return decode(fen, o.logits_move.data as Float32Array)
  })
  queue = run.catch(() => {})
  return run
}

export function seeded(seed: number) {
  seed = (seed * 7919) % 2147483646 + 1
  return () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647 }
}

/** An independent, much deeper opinion. Shared between runs through a cache on disk. */
const CACHE = 'arena/.cache/judge.jsonl'
const known = new Map<string, number>()
if (existsSync(CACHE)) for (const l of readFileSync(CACHE, 'utf8').split('\n')) try { const [k, v] = JSON.parse(l); known.set(k, v) } catch { /* partial line */ }
export async function judge(e: Engine, pos: Pos, uci?: string): Promise<number> {
  const key = `${pos.moves.join(' ')}|${uci ?? ''}`
  if (!known.has(key)) {
    const { lines } = await e.search(pos, { ms: JUDGE_NODES / NODES_PER_MS, multipv: 1, only: uci ? [uci] : undefined })
    known.set(key, lines[0].score)
    mkdirSync('arena/.cache', { recursive: true })
    appendFileSync(CACHE, JSON.stringify([key, lines[0].score]) + '\n')
  }
  return known.get(key)!
}

const bots = import.meta.glob<Record<string, Bot>>('../src/bots/*.ts')

export interface Spec { name: string; bot: Bot; old: boolean; level: number; rating: number; elo?: number; noHuman: boolean }
/** `new:tricky@2`, `old:tricky@0`, `maia@1200`, `sf@1500`. Add `-nomaia` to hide Maia from a bot. */
export async function parse(text: string): Promise<Spec> {
  const m = text.match(/^(?:(new|old):)?(\w+?)(?:@(\d+))?(-nomaia)?$/)
  if (!m) throw new Error(`Bad player: ${text}`)
  const [, side = 'new', id, n, hide] = m
  const num = n ? Number(n) : undefined
  if (id === 'sf') return { name: text, old: false, level: 2, rating: 1500, elo: num, noHuman: true,
    bot: { id, name: 'Stockfish', blurb: '', choose: async (c) => ({ uci: (await c.search(c.pos, { ms: 400, elo: num })).best, note: '-' }) } }
  const bot = side === 'old'
    ? ((await import('./baseline/index')).BOTS.find((b) => b.id === id) as Bot)
    : (await bots[`../src/bots/${id}.ts`]?.())?.[id]
  if (!bot) throw new Error(`No bot ${id}`)
  return { name: text, bot, old: side === 'old', level: num !== undefined && id !== 'maia' ? num : side === 'old' ? 2 : 3, rating: id === 'maia' ? num ?? 1500 : 1500, noHuman: !!hide }
}

export interface Meter { ms: number; maia: number }
export async function context(s: Spec, e: Engine, pos: Pos, mem: Ctx['mem'], rng: () => number, seed: number, meter: Meter, me = turnOf(pos)): Promise<Ctx> {
  const raw: Ctx['search'] = (p, o: SearchOpts) => { meter.ms += o.ms; return e.search(p, o) }
  let search = raw
  if (s.bot.option === 'level') search = s.old
    ? (await import('./baseline/index')).weaken(raw, s.level, rng)
    : weaken(raw, s.level, me, seed)
  const count: Ctx['policy'] = (f, r) => { meter.maia++; return human(f, r) }
  return { pos, search, policy: count, human: s.noHuman ? undefined : count, strength: 20, rating: s.rating, rng, mem }
}

export interface Played { moves: string[]; score: number; text: string; notes: string[] }
/** One game from an opening. `score` is from White's side. Long games are judged. */
export async function game(w: Spec, b: Spec, opening: string[], seed: number, e: Engine, referee: Engine, maxPlies = 200): Promise<Played> {
  const rng = seeded(seed)
  const mems: Ctx['mem'][] = [{}, {}]
  let pos: Pos = { moves: [...opening] }
  const c = board(pos)
  const notes: string[] = []
  const meter = { ms: 0, maia: 0 }
  for (;;) {
    const o = outcome(c)
    if (o) return { moves: pos.moves, score: o.score === '1-0' ? 1 : o.score === '0-1' ? 0 : 0.5, text: o.text, notes }
    if (pos.moves.length >= maxPlies) {
      const v = (await judge(referee, pos)) * (c.turn() === 'w' ? 1 : -1)
      return { moves: pos.moves, score: v > 200 ? 1 : v < -200 ? 0 : 0.5, text: `Stopped at ${maxPlies} plies, White ${v}`, notes }
    }
    const i = pos.moves.length % 2, me = i ? b : w, foe = i ? w : b
    const foeColour = i ? 'w' : 'b'
    if (foe.bot.prepare) await foe.bot.prepare(await context(foe, e, pos, mems[1 - i], rng, seed, meter, foeColour))
    const ch = await me.bot.choose(await context(me, e, pos, mems[i], rng, seed, meter))
    play(c, ch.uci)
    notes.push(ch.note)
    pos = { moves: [...pos.moves, ch.uci] }
  }
}

export async function pool<T, R>(items: T[], n: number, work: (t: T, i: number, worker: number) => Promise<R>): Promise<R[]> {
  const out: R[] = []
  let next = 0
  await Promise.all(Array.from({ length: n }, async (_, w) => { while (next < items.length) { const i = next++; out[i] = await work(items[i], i, w) } }))
  return out
}
export const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0)
