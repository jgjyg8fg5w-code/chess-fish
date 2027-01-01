import type { PieceSymbol } from 'chess.js'

/** What just happened, from the bot's point of view. `you` is the person. */
export type Moment =
  | { kind: 'start' }
  | { kind: 'youCapture' | 'iCapture'; piece: PieceSymbol }
  | { kind: 'youCheck' | 'iCheck' | 'youPromote' | 'iPromote' | 'youCastle' | 'takeback' | 'hint' | 'slow' }
  | { kind: 'youSlip' | 'youShine' }
  | { kind: 'youWin' | 'iWin' | 'draw' }

/** A short line in the bot's own voice, or null to stay quiet. Avoids repeating `recent` lines. */
export function banter(_bot: string, _m: Moment, _recent: string[], _rng: () => number = Math.random): string | null { return null }
