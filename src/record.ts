type Tally = { w: number; l: number; d: number }
const all = (): Record<string, unknown> => {
  try {
    const v = JSON.parse(localStorage.getItem('record')!)
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {}
  } catch { return {} }
}
const count = (v: unknown) => (typeof v === 'number' && v > 0 ? Math.floor(v) : 0)

export function tally(bot: string): Tally {
  const t = all()[bot] as Partial<Tally> | null | undefined
  return { w: count(t?.w), l: count(t?.l), d: count(t?.d) }
}
export function addResult(bot: string, r: keyof Tally) {
  const t = tally(bot)
  t[r]++
  try { localStorage.setItem('record', JSON.stringify({ ...all(), [bot]: t })) } catch { /* the game matters more than the score */ }
}
export function recordOf(bot: string): string {
  const { w, l, d } = tally(bot)
  return w + l + d ? `You’ve won ${w}, lost ${l} and drawn ${d}` : ''
}
/** A friendlier `recordOf` for the setup screen. Empty before the first game. */
export function historyOf(bot: string): string {
  const { w, l, d } = tally(bot), n = w + l + d
  if (!n) return ''
  if (n === 1) return w ? 'You’ve played once, and won' : d ? 'You’ve played once, and drawn' : 'You’ve played once, and it got away'
  if (w === n) return `You’ve won all ${n} games`
  if (w) return `You’ve won ${w} of ${n} games`
  return d ? `No wins yet in ${n} games, but ${d === 1 ? 'a draw' : `${d} draws`}` : `No wins yet in ${n} games`
}
