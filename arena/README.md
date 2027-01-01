# Arena

Measures bots against each other and against their own past. `arena/baseline` is a frozen copy of the version 1.1 bots.

- `node scripts/arena.mjs suite old:tricky@2 new:tricky@3 --n 50 --jobs 3` puts both on the same positions. A much deeper search judges the moves. `loss` is centipawns given away, `ms` the thinking time asked for.
- `node scripts/arena.mjs games new:tricky@3 maia@1500 10 --jobs 3 -v` plays whole games with colours swapped. `sf@1500` is rating-limited Stockfish.
- `node scripts/arena.mjs lab name args` runs `main(args)` from `arena/lab/name.ts`, for throwaway experiments (git-ignored).

`@n` is the level (new bots: 0 Tiny, 1 Gentle, 2 Club, 3 Full; old bots start at Gentle), or Maia's rating. `-nomaia` hides Maia, as on a device that hasn't downloaded it. `arena/persona/<bot>.ts` exports `persona(sample)`, which adds that bot's own measures of character to `suite`.
