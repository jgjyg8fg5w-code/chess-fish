import '@fontsource-variable/schibsted-grotesk'
import '@lichess-org/chessground/assets/chessground.base.css'
import '@lichess-org/chessground/assets/chessground.cburnett.css'
import './ui/style.css'
import { browserEngine } from './engine'
import { Game, type Saved, type Setup } from './game'
import { Maia } from './maia'
import { DEFAULTS, setupScreen, type Prefs } from './ui/setup'
import { tableScreen } from './ui/table'

const root = document.getElementById('app')!
const engine = browserEngine()
const maia = new Maia()
const read = <T>(k: string): T | null => { try { return JSON.parse(localStorage.getItem(k)!) } catch { return null } }
const write = (k: string, v: unknown) => localStorage.setItem(k, JSON.stringify(v))

let close = () => {}

function home() {
  close()
  close = () => {}
  const saved = read<Saved>('game')
  setupScreen(root, { ...DEFAULTS, ...read<Prefs>('prefs') }, maia, {
    save: (p) => write('prefs', p),
    start: (s) => start(s),
    resume: saved?.moves.length ? () => start(saved.setup, saved.moves) : undefined,
  })
  scrollTo(0, 0)
}

function start(setup: Setup, moves: string[] = []) {
  close()
  let game: Game
  try {
    game = new Game(setup, engine, (f, r) => maia.policy(f, r), moves)
  } catch {
    localStorage.removeItem('game') // unreadable save
    return home()
  }
  close = tableScreen(root, game, {
    leave: home,
    rematch: () => start(setup),
    changed: () => (game.result ? localStorage.removeItem('game') : write('game', game.saved)),
  })
  scrollTo(0, 0)
}

home()
if ('serviceWorker' in navigator && import.meta.env.PROD)
  navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`)
