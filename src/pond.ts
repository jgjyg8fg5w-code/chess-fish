import { tally } from './record'

/** Every bot, easiest to beat first: measured at the lowest level against Maia at 1000. */
export const ORDER = ['worst', 'pacifist', 'draw', 'brilliant', 'mirror', 'tricky', 'berserk', 'premove', 'drunk', 'greedy', 'maia', 'stockfish']

/** How a win was earned. */
export interface Win { bot: string; level: number; helped: boolean }

/** Which stars each bot has given up, as bits, so they can be earned in any order. */
type Pond = Record<string, number>
const WON = 1, UNAIDED = 2, CLUB = 4
const count = (bits = 0) => [WON, UNAIDED, CLUB].filter((b) => bits & b).length

/** What we know when storage is missing or blocked. */
let memory: Pond | undefined
/** The last save failed, so what is stored is out of date. */
let stuck = false

function load(): Pond {
  if (stuck && memory) return memory
  try {
    const v = JSON.parse(localStorage.getItem('pond')!)
    if (v && typeof v === 'object' && !Array.isArray(v))
      return Object.fromEntries(ORDER.filter((id) => typeof v[id] === 'number' && v[id] & 7).map((id) => [id, (v[id] & 7) | WON]))
  } catch { /* unreadable, so fall back */ }
  // Wins from before the pond existed.
  return (memory ??= Object.fromEntries(ORDER.filter((id) => tally(id).w).map((id) => [id, WON])))
}
function save(p: Pond) {
  memory = p
  try { localStorage.setItem('pond', JSON.stringify(p)); stuck = false } catch { stuck = true /* kept for this visit only */ }
}
// Right away, so a win recorded later today can't be mistaken for an old one.
save(load())

/** 0 to 3. One for a win, one for a win without take-backs or hints, one for a win at Club or above (or the bot's equivalent). */
export function stars(bot: string): number { return count(load()[bot]) }

/** Saves a win and says what is new, so the screen can celebrate it. */
export function caught(w: Win): { first: boolean; stars: number; gained: number } {
  const pond = load(), old = pond[w.bot] ?? 0
  const now = old | WON | (w.helped ? 0 : UNAIDED) | (w.level >= 1 ? CLUB : 0)
  save({ ...pond, [w.bot]: now })
  return { first: !old, stars: count(now), gained: count(now) - count(old) }
}
/** The easiest bot not caught yet, or null when the pond is empty. */
export function next(): string | null {
  const pond = load()
  return ORDER.find((id) => !pond[id]) ?? null
}
export function total(): { caught: number; stars: number } {
  const all = Object.values(load())
  return { caught: all.length, stars: all.reduce((n, bits) => n + count(bits), 0) }
}
