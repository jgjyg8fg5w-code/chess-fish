import type { PieceSymbol } from 'chess.js'
import { describe, expect, test } from 'vitest'
import { NEUTRAL, VOICES, banter, type Moment } from '../src/banter'
import { ORDER } from '../src/pond'
import { PIECE_NAME } from '../src/position'

type Kind = Moment['kind']
const PIECES = ['p', 'n', 'b', 'r', 'q'] as PieceSymbol[]
const COMMON: Kind[] = ['start', 'youCapture', 'iCapture', 'youCheck', 'iCheck', 'youSlip', 'youShine', 'youWin', 'iWin', 'draw']
const MUST: Kind[] = ['start', 'youWin', 'iWin', 'draw']
const KINDS = Object.keys(NEUTRAL) as Kind[]
const moments = (kind: Kind): Moment[] =>
  kind === 'youCapture' || kind === 'iCapture' ? PIECES.map((piece) => ({ kind, piece })) : [{ kind } as Moment]
/** Always speaks, and picks the line at `at` from 0 to 1. */
const pick = (at: number) => { let n = 0; return () => (n++ ? at : 0) }
/** Every line it would say, by asking until it repeats itself or goes quiet. */
function every(bot: string, m: Moment): string[] {
  const said: string[] = []
  for (;;) {
    const l = banter(bot, m, said, pick(0))
    if (l === null || said.includes(l)) return said
    said.push(l)
  }
}

test('there is a voice for every fish', () => expect(Object.keys(VOICES).sort()).toEqual([...ORDER].sort()))

test('no line is used twice', () => {
  const all = [NEUTRAL, ...Object.values(VOICES)].flatMap((v) => Object.values(v).flat())
  expect(all.filter((l, i) => all.indexOf(l) !== i)).toEqual([])
})

describe.each([...ORDER, 'someone new'])('%s', (bot) => {
  test('has enough to say, and it fits beside the name', () => {
    for (const kind of KINDS) for (const m of moments(kind)) {
      const lines = every(bot, m)
      if (COMMON.includes(kind)) expect(lines.length, kind).toBeGreaterThanOrEqual(3)
      for (const l of lines) {
        expect(l.length, l).toBeLessThanOrEqual(42)
        expect(l, l).toMatch(/^[A-Z][A-Za-z ,.?’-]+[.?]$/)
        expect(l).not.toMatch(/^Premove locked/)
      }
    }
  })
  test('names the right piece', () => {
    for (const m of [...moments('youCapture'), ...moments('iCapture')]) if ('piece' in m)
      for (const l of every(bot, m)) for (const p of PIECES)
        if (p !== m.piece) expect(l.toLowerCase()).not.toContain(PIECE_NAME[p])
  })
  test('always greets and says goodbye, even when out of new lines', () => {
    for (const kind of MUST) {
      const m = { kind } as Moment
      expect(banter(bot, m, [], () => 0.999)).toBeTruthy()
      expect(banter(bot, m, every(bot, m), () => 0.999)).toBeTruthy()
    }
  })
})

test('avoids recent lines, and stays quiet rather than repeat a small one', () => {
  const m: Moment = { kind: 'iCapture', piece: 'q' }
  const said = every('greedy', m)
  expect(banter('greedy', m, said.slice(1), pick(0.99))).toBe(said[0])
  expect(banter('greedy', m, said, pick(0))).toBeNull()
})

test('says less about pawns than queens', () => {
  const rate = (piece: PieceSymbol) => {
    let n = 0
    for (let i = 0; i < 1000; i++) if (banter('maia', { kind: 'youCapture', piece }, [], () => (i + 0.5) / 1000)) n++
    return n / 1000
  }
  expect(rate('p')).toBeLessThan(0.5)
  expect(rate('p')).toBeGreaterThan(0.1)
  expect(rate('q')).toBe(1)
})
