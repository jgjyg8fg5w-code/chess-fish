import { readFileSync, writeFileSync } from 'node:fs'
import type { Choice, Ctx } from '../src/bots/types'
import type { Engine } from '../src/engine'
import { board, outcome, turnOf, type Pos } from '../src/position'
import { context, engine, game, human, judge, mean, parse, pool, seeded, shutdown, type Meter } from './lib'

export interface Sample {
  pos: Pos
  choice: Choice
  /** The judge's view for the side to move: the best move, and the one played. */
  best: number
  score: number
  /** Spare engine for the persona's own measurements. */
  engine: Engine
  judge(pos: Pos, uci?: string): Promise<number>
  human: typeof human
}
export type Persona = (s: Sample) => Promise<Record<string, number | undefined>>

const personas = import.meta.glob<{ persona: Persona }>('./persona/*.ts')
const labs = import.meta.glob<{ main(args: string[]): Promise<void> }>('./lab/*.ts')

const args = process.argv.slice(2)
const flag = (name: string, d: string) => { const i = args.indexOf(`--${name}`); return i < 0 ? d : args.splice(i, 2)[1] }
const jobs = Number(flag('jobs', '3')), count = Number(flag('n', '1000')), file = flag('suite', 'arena/suite.json'), seed0 = Number(flag('seed', '1'))
const verbose = args.includes('-v') && !!args.splice(args.indexOf('-v'), 1)
const [cmd, ...rest] = args
const suite = () => (JSON.parse(readFileSync(file, 'utf8')) as string[]).slice(0, count).map((m) => ({ moves: m.split(' ') }))
const cap = (v: number) => Math.max(-1000, Math.min(1000, v))

/** Same positions for each player: how good the moves are, what they cost, and how much character they show. */
async function runSuite(names: string[]) {
  const rows: Record<string, Record<string, string>> = {}
  for (const name of names) {
    const spec = await parse(name)
    const persona = (await personas[`./persona/${spec.bot.id}.ts`]?.())?.persona
    const es = Array.from({ length: jobs }, () => [engine(), engine(), engine()])
    const got = await pool(suite(), jobs, async (pos, i, w) => {
      const [play, ref, spare] = es[w]
      const mem: Ctx['mem'] = {}, rng = seeded(seed0 * 1000 + i), prep: Meter = { ms: 0, maia: 0 }, m: Meter = { ms: 0, maia: 0 }
      if (spec.bot.prepare) await spec.bot.prepare(await context(spec, play, { moves: pos.moves.slice(0, -1) }, mem, rng, i, prep, turnOf(pos)))
      const choice = await spec.bot.choose(await context(spec, play, pos, mem, rng, i, m))
      const best = await judge(ref, pos), score = await judge(ref, pos, choice.uci)
      const loss = Math.max(0, cap(best) - cap(score))
      const extra = persona ? await persona({ pos, choice, best, score, engine: spare, judge: (p, u) => judge(ref, p, u), human }) : {}
      if (verbose) console.log(name, i, choice.uci, choice.note, `best ${best} played ${score}`, JSON.stringify(extra))
      return { loss, blunder: loss >= 200 ? 100 : 0, ms: m.ms, maxMs: m.ms, prepMs: prep.ms, maia: m.maia + prep.maia, ...extra } as Record<string, number>
    })
    const keys = [...new Set(got.flatMap((g) => Object.keys(g)))]
    rows[name] = Object.fromEntries(keys.map((k) => {
      const xs = got.map((g) => g[k]).filter((x) => x !== undefined && !Number.isNaN(x))
      return [k === 'blunder' ? 'blunder%' : k, (k === 'maxMs' ? Math.max(...xs) : mean(xs)).toFixed(2)]
    }))
  }
  console.table(rows)
}

/** Whole games with colours swapped from each opening. */
async function runGames(a: string, b: string, n: number) {
  const A = await parse(a), B = await parse(b)
  const opens = suite().map((p) => p.moves.slice(0, 6))
  const es = Array.from({ length: jobs }, () => [engine(), engine()])
  const got = await pool(Array.from({ length: n }, (_, i) => i), jobs, async (i, _, w) => {
    const white = i % 2 === 0
    const g = await game(white ? A : B, white ? B : A, opens[((i >> 1) + seed0 * 7) % opens.length], seed0 * 1000 + i, es[w][0], es[w][1])
    const score = white ? g.score : 1 - g.score
    console.log(`${i} ${a} as ${white ? 'White' : 'Black'}: ${score}  ${g.text}, ${g.moves.length} plies`)
    if (verbose) console.log(g.moves.join(' '))
    return score
  })
  const w = got.filter((s) => s === 1).length, d = got.filter((s) => s === 0.5).length
  console.log(`${a} v ${b}: +${w} =${d} -${got.length - w - d}  ${(mean(got) * 100).toFixed(0)}%`)
}

/** Positions from games between people-like players of mixed strength. */
async function makeSuite(out: string, n: number) {
  const e = engine(), rng = seeded(seed0), got: string[] = []
  for (let g = 0; got.length < n; g++) {
    const rating = 900 + 100 * Math.floor(rng() * 12)
    let pos: Pos = { moves: [] }
    const stops = [6 + Math.floor(rng() * 22), 30 + Math.floor(rng() * 40)]
    while (pos.moves.length <= 72 && got.length < n) {
      const c = board(pos)
      if (outcome(c)) break
      if (stops.includes(pos.moves.length) && Math.abs(await judge(e, pos)) < 450) got.push(pos.moves.join(' '))
      const ps = (await human(c.fen(), rating)).filter(([, p], i) => !i || p > 0.03)
      let r = rng() * ps.reduce((s, p) => s + p[1], 0)
      const pick = ps.find((p) => (r -= p[1]) <= 0) ?? ps[0]
      pos = { moves: [...pos.moves, pick[0]] }
    }
  }
  writeFileSync(out, JSON.stringify(got, null, 0).replaceAll('","', '",\n"') + '\n')
  console.log(`${got.length} positions`)
}

export async function main() {
  const t = Date.now()
  if (cmd === 'suite') await runSuite(rest)
  else if (cmd === 'games') await runGames(rest[0], rest[1], Number(rest[2] ?? 8))
  else if (cmd === 'make') await makeSuite(rest[0], Number(rest[1]))
  else if (cmd === 'lab') await (await labs[`./lab/${rest[0]}.ts`]()).main(rest.slice(1))
  else console.log('suite <player…> | games <a> <b> [n] | make <file> <n> | lab <name> [args]   (--jobs 3 --n 50 --seed 1 --suite file -v)')
  console.log(`${((Date.now() - t) / 1000).toFixed(0)}s`)
  shutdown()
}
