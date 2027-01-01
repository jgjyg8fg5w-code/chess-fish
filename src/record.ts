type Tally = { w: number; l: number; d: number }
const all = (): Record<string, Tally> => { try { return JSON.parse(localStorage.getItem('record')!) ?? {} } catch { return {} } }

export function addResult(bot: string, r: keyof Tally) {
  const rec = all()
  const t = (rec[bot] ??= { w: 0, l: 0, d: 0 })
  t[r]++
  localStorage.setItem('record', JSON.stringify(rec))
}
export function recordOf(bot: string): string {
  const t = all()[bot]
  return t ? `You’ve won ${t.w}, lost ${t.l} and drawn ${t.d}` : ''
}
