# Chess Fish

Play chess against twelve strange fish, or watch two of them fight. It runs in the browser on a PC or phone, installs like an app, and works offline.

**Open it:** https://jgjyg8fg5w-code.github.io/chess-fish/

| Bot | How it picks a move |
|---|---|
| Stockfish | Full strength, or limited to about 1320 and up |
| Maia | Samples from what people at your chosen rating play |
| Brilliant Fish | The biggest sacrifice that roughly holds up |
| Tricky Fish | The position where replies that look good at a glance lose |
| Premove Fish | Commits to a move before seeing yours |
| Worstfish | The lowest-scoring legal move |
| Drawfish | The move closest to 0.00 |
| Berserker | Pressure on your king, within reason |
| Pacifist | No captures or checks unless forced |
| Greedy Fish | The most valuable capture |
| Mirror Fish | Your last move, mirrored, unless that loses on the spot |
| Drunk Fish | Good moves that get blurrier as the game goes on |

Most bots have four levels: Tiny, Gentle, Club and Full. Beat a fish to catch it. With the helping hand on, you get hints, a word before a big mistake, and a fish that talks back.



## Development

`npm install`, then `npm run dev`. `npm test` runs the bots against the real engines. After `npm run build` and `npm run preview`, `node scripts/e2e.mjs` plays the app in Chrome and WebKit.

To publish, push the contents of `dist` to the `gh-pages` branch.

## Licences

The app is AGPL-3.0-or-later. It includes:

- [Stockfish](https://stockfishchess.org) through [Stockfish.js](https://github.com/nmrugg/stockfish.js), GPL-3.0
- [Maia-3](https://github.com/CSSLab/maia3) by CSSLab, AGPL-3.0, with its model and move table from [maia-platform-frontend](https://github.com/CSSLab/maia-platform-frontend), GPL-3.0
- [chessground](https://github.com/lichess-org/chessground), GPL-3.0-or-later, with Colin M.L. Burnett's pieces
- [chess.js](https://github.com/jhlywa/chess.js), BSD-2-Clause, [ONNX Runtime](https://onnxruntime.ai), MIT, and Schibsted Grotesk, OFL-1.1
