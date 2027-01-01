/** Every bot, easiest to beat first. */
export const ORDER = ['worst', 'pacifist', 'drunk', 'mirror', 'greedy', 'draw', 'premove', 'berserk', 'tricky', 'brilliant', 'maia', 'stockfish']

/** How a win was earned. */
export interface Win { bot: string; level: number; helped: boolean }
/** 0 to 3. One for a win, one for a win without take-backs or hints, one for a win at Club or above (or the bot's equivalent). */
export function stars(_bot: string): number { return 0 }
/** Saves a win and says what is new, so the screen can celebrate it. */
export function caught(_w: Win): { first: boolean; stars: number; gained: number } { return { first: false, stars: 0, gained: 0 } }
/** The easiest bot not caught yet, or null when the pond is empty. */
export function next(): string | null { return ORDER[0] }
export function total(): { caught: number; stars: number } { return { caught: 0, stars: 0 } }
