# Chess Fish: design (approved 2027-01-01)

**Intent.** One very minimal, modern chess app for PC and iPhone: play a bot, or watch two fight. The bots' personalities are the point.

**Goals.** 12 bots that visibly behave as named; offline after first load; board-first interface, light and dark; optional evaluation bar; one-line bot status that never spoils a trap or premove; undo, flip, pause, speed, PGN export.

**Non-goals.** Accounts, online play, clocks, opening books, coaching.

**Constraints.** No Mac, so no native iOS build. Hosted under `/chess-fish/` on GitHub Pages, without custom headers, so engines are single-threaded. Stockfish is GPL and Maia AGPL, so the source is public.

**Approaches.** Installable web app (picked: one codebase, no signing). Native iOS (needs a Mac, weekly re-signing). Separate apps (double the work).

**Builder's calls.** Vite and plain TypeScript, chess.js, chessground, Stockfish 19 lite, Maia-3 through ONNX Runtime. Maia downloads on demand and is cached apart from the app.
