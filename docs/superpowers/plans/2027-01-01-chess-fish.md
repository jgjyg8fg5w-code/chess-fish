# Chess Fish Implementation Plan

**Goal:** Build and publish the app in `../specs/2027-01-01-chess-fish-design.md`, executed inline.

**Architecture:** `Engine` queues searches on one Stockfish worker and returns a score for every legal move. Each bot is a `choose(ctx)` function over those scores. `Game` runs the turn loop; the UI only renders it.

## Global constraints
- Every search sets MultiPV and strength itself. Positions are sent as start + moves, so repetitions are seen.
- Every URL works under `/chess-fish/`.
- Premove Fish commits before the reply exists.

## Review focus
- Undo or a new game while a bot thinks: the stale move is dropped.
- Replying before a premove is locked: the lock still ignores the reply.
- Maia's download failing: a clear error and a retry, and the app still works.
- Promotions, including Maia as Black.
- Closing the app mid-game: the game resumes.

## Tasks
- [x] 1. `src/position.ts`, `src/engine.ts`: rules helpers and search queue (`test/engine.test.ts`)
- [x] 2. `src/maia/`: encoding and worker (`test/maia.test.ts`)
- [x] 3. `src/bots/`: 12 bots (`test/bots.test.ts`, `test/matches-*.test.ts`)
- [x] 4. `src/game.ts`: turn loop (`test/game.test.ts`)
- [x] 5. `src/ui/`: setup and game screens
- [x] 6. Service worker, icons, publishing, browser checks (`scripts/`)
