import { afterEach, beforeEach, expect, test, vi } from 'vitest'

let data: Map<string, string>
const store = (over: Partial<Storage> = {}) => vi.stubGlobal('localStorage', {
  getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k), ...over,
})
/** Loads the modules afresh, as opening the app would. */
const open = async () => {
  vi.resetModules()
  return { ...(await import('../src/record')), ...(await import('../src/pond')) }
}
const blocked = () => { throw new Error('blocked') }
beforeEach(() => { data = new Map(); store() })
afterEach(() => vi.unstubAllGlobals())

test('an empty pond', async () => {
  const p = await open()
  expect([p.stars('worst'), p.next(), p.total()]).toEqual([0, 'worst', { caught: 0, stars: 0 }])
})

test('stars come from different wins and are kept', async () => {
  let p = await open()
  expect(p.caught({ bot: 'draw', level: 0, helped: true })).toEqual({ first: true, stars: 1, gained: 1 })
  expect(p.caught({ bot: 'draw', level: 2, helped: true })).toEqual({ first: false, stars: 2, gained: 1 })
  expect(p.caught({ bot: 'draw', level: 2, helped: true })).toEqual({ first: false, stars: 2, gained: 0 })
  p = await open()
  expect(p.stars('draw')).toBe(2)
  expect(p.caught({ bot: 'draw', level: 0, helped: false })).toEqual({ first: false, stars: 3, gained: 1 })
  expect(p.caught({ bot: 'worst', level: 1, helped: false })).toEqual({ first: true, stars: 3, gained: 3 })
  expect(p.total()).toEqual({ caught: 2, stars: 6 })
})

test('next goes from easiest to hardest, then stops', async () => {
  const p = await open()
  for (const bot of p.ORDER) {
    expect(p.next()).toBe(bot)
    p.caught({ bot, level: 0, helped: true })
  }
  expect(p.next()).toBeNull()
})

test('old wins count as caught with one star', async () => {
  data.set('record', JSON.stringify({ tricky: { w: 2, l: 1, d: 0 }, draw: { w: 0, l: 3, d: 1 }, gone: { w: 9, l: 0, d: 0 } }))
  const p = await open()
  expect([p.stars('tricky'), p.stars('draw'), p.total()]).toEqual([1, 0, { caught: 1, stars: 1 }])
  expect(p.caught({ bot: 'tricky', level: 0, helped: false })).toEqual({ first: false, stars: 2, gained: 1 })
})

test('a new win is a first catch even though the record was saved just before', async () => {
  const p = await open()
  p.addResult('maia', 'w')
  expect(p.caught({ bot: 'maia', level: 0, helped: true }).first).toBe(true)
})

test.each(['{', '5', '[]', 'null', '"x"', '{"worst":null}', '{"worst":"3"}', '{"worst":{"w":"2"}}'])('survives %s in storage', async (bad) => {
  data.set('pond', bad)
  data.set('record', bad)
  const p = await open()
  expect([p.stars('worst'), p.total(), p.recordOf('worst')]).toEqual([0, { caught: 0, stars: 0 }, ''])
  p.addResult('worst', 'w')
  expect(p.caught({ bot: 'worst', level: 1, helped: false })).toEqual({ first: true, stars: 3, gained: 3 })
  expect((await open()).stars('worst')).toBe(3)
  expect(p.historyOf('worst')).toBe('You’ve played once, and won')
})

test('a damaged pond falls back to the record', async () => {
  data.set('pond', '{oops')
  data.set('record', '{"greedy":{"w":1,"l":0,"d":0}}')
  expect((await open()).stars('greedy')).toBe(1)
})

test.each<[string, () => void]>([
  ['missing', () => vi.stubGlobal('localStorage', undefined)],
  ['read-only', () => store({ setItem: blocked })],
  ['blocked', () => store({ getItem: blocked, setItem: blocked })],
  ['forbidden', () => Object.defineProperty(globalThis, 'localStorage', { configurable: true, get: blocked })],
])('works for this visit when storage is %s', async (_, stub) => {
  stub()
  const p = await open()
  p.addResult('worst', 'w')
  expect(p.caught({ bot: 'worst', level: 0, helped: true })).toEqual({ first: true, stars: 1, gained: 1 })
  expect([p.stars('worst'), p.next()]).toEqual([1, 'pacifist'])
})

test('a full storage doesn’t hide new catches behind old ones', async () => {
  data.set('pond', '{"worst":1}')
  store({ setItem: blocked })
  const p = await open()
  expect(p.caught({ bot: 'draw', level: 0, helped: true }).first).toBe(true)
  expect([p.stars('draw'), p.stars('worst')]).toEqual([1, 1])
  expect(p.caught({ bot: 'draw', level: 0, helped: true }).first).toBe(false)
})

test('history in plain words', async () => {
  const p = await open()
  const say = (w: number, l: number, d: number) => { data.set('record', JSON.stringify({ worst: { w, l, d } })); return p.historyOf('worst') }
  expect(say(0, 0, 0)).toBe('')
  expect(say(1, 0, 0)).toBe('You’ve played once, and won')
  expect(say(0, 1, 0)).toBe('You’ve played once, and it got away')
  expect(say(0, 0, 1)).toBe('You’ve played once, and drawn')
  expect(say(4, 0, 0)).toBe('You’ve won all 4 games')
  expect(say(3, 4, 1)).toBe('You’ve won 3 of 8 games')
  expect(say(0, 4, 1)).toBe('No wins yet in 5 games, but a draw')
  expect(say(0, 2, 2)).toBe('No wins yet in 4 games, but 2 draws')
  expect(say(0, 5, 0)).toBe('No wins yet in 5 games')
  expect(p.recordOf('worst')).toBe('You’ve won 0, lost 5 and drawn 0')
})
