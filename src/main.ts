import '@fontsource-variable/schibsted-grotesk'
import '@lichess-org/chessground/assets/chessground.base.css'
import '@lichess-org/chessground/assets/chessground.cburnett.css'
import './ui/style.css'
import { botById } from './bots'
import { browserEngine } from './engine'
import { Game, type Saved, type Setup } from './game'
import { Maia } from './maia'
import { NATIVE } from './native'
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
    game = new Game(setup, engine, (f, r) => maia.policy(f, r), moves, undefined, undefined,
      { human: () => (maia.ready ? (f, r) => maia.policy(f, r) : undefined) })
  } catch {
    localStorage.removeItem('game') // unreadable save
    return home()
  }
  // Bots that study people borrow Maia quietly, if it's already here. They cope without it.
  if ([setup.w, setup.b].some((p) => p.bot && botById(p.bot)?.studiesPeople)) maia.load(false).catch(() => {})
  close = tableScreen(root, game, {
    leave: home,
    rematch: () => start(setup),
    changed: () => (game.result ? localStorage.removeItem('game') : write('game', game.saved)),
  })
  scrollTo(0, 0)
}

home()
if ('serviceWorker' in navigator && import.meta.env.PROD && !NATIVE) {
  // A finished update is applied right away when the app opens, never during a game.
  const hadOne = !!navigator.serviceWorker.controller
  navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).then((reg) => {
    const apply = () => { if (hadOne && reg.waiting && root.querySelector('.setup')) reg.waiting.postMessage('apply') }
    apply()
    reg.addEventListener('updatefound', () => reg.installing?.addEventListener('statechange', apply))
  })
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadOne && root.querySelector('.setup')) location.reload() })
}
