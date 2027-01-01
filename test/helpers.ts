import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { afterAll } from 'vitest'
import * as ort from 'onnxruntime-web/wasm'
import { Engine } from '../src/engine'
import { decode, encode } from '../src/maia/encode'
import type { Ctx } from '../src/bots/types'
import type { Pos } from '../src/position'

const kids: { kill(): void }[] = []
afterAll(() => kids.forEach((k) => k.kill()))

export function nodeEngine(nodesPerMs = 60, log?: string[]): Engine {
  const p = spawn(process.execPath, ['node_modules/stockfish/bin/stockfish-19-lite-single.js'])
  kids.push(p)
  p.stdin.on('error', () => {}) // a search may still be queued when the tests end
  let buf = ''
  return new Engine({
    post: (c) => { log?.push(c); p.stdin.write(c + '\n') },
    listen: (cb) => p.stdout.on('data', (d) => {
      const parts = (buf + d).split(/\r?\n/)
      buf = parts.pop()!
      parts.forEach(cb)
    }),
  }, nodesPerMs)
}

let session: Promise<ort.InferenceSession> | null = null
export async function policy(fen: string, rating: number) {
  ort.env.wasm.numThreads = 1
  session ??= ort.InferenceSession.create(new Uint8Array(readFileSync('public/maia/maia3.onnx')), { graphOptimizationLevel: 'basic' })
  const one = () => new ort.Tensor('float32', [rating], [1])
  const o = await (await session).run({ tokens: new ort.Tensor('float32', encode(fen), [1, 64, 12]), elo_self: one(), elo_oppo: one() })
  return decode(fen, o.logits_move.data as Float32Array)
}

export function seeded(seed = 1) {
  return () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647 }
}

export function ctx(engine: Engine, moves: string[] | string, over: Partial<Ctx> = {}): Ctx {
  const pos: Pos = { moves: typeof moves === 'string' ? moves.split(' ').filter(Boolean) : moves }
  return { pos, search: (p, o) => engine.search(p, o), policy, strength: 20, rating: 1500, rng: seeded(), mem: {}, ...over }
}
