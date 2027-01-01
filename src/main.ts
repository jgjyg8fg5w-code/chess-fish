import '@fontsource-variable/schibsted-grotesk'
import '@lichess-org/chessground/assets/chessground.base.css'
import '@lichess-org/chessground/assets/chessground.cburnett.css'
import './ui/style.css'
import { LEVELS, botById } from './bots'
import { slip } from './coach'
import { browserEngine } from './engine'
import { Game, type Saved, type Setup } from './game'
import { Maia } from './maia'
import { NATIVE } from './native'
import { next } from './pond'
import { DEFAULTS, setupScreen, type Prefs } from './ui/setup'
import { tableScreen } from './ui/table'

const root = document.getElementById('app')!
const engine = browserEngine()
const maia = new Maia()
const read = <T>(k: string): T | null => { try { return JSON.parse(localStorage.getItem(k)!) } catch { return null } }
const write = (k: string, v: unknown) => localStorage.setItem(k, JSON.stringify(v))

/** Levels are saved by number, so ones saved before an easier level was added in front move up. */
const shift = (levels = 3) => LEVELS.length - levels
type Stamped<T> = T & { levels?: number }
function prefs(): Prefs {
  const old = read<Stamped<Prefs>>('prefs')
  if (!old) return { ...DEFAULTS, foe: next() ?? DEFAULTS.foe }
  return { ...DEFAULTS, ...old, level: (old.level ?? 0) + shift(old.levels) }
}
const keep = (p: Prefs) => write('prefs', { ...p, levels: LEVELS.length })

let close = () => {}

function home() {
  close()
  close = () => {}
  const saved = read<Stamped<Saved>>('game')
  for (const p of saved ? [saved.setup.w, saved.setup.b] : []) p.level = (p.level ?? 0) + shift(saved!.levels)
  setupScreen(root, prefs(), maia, {
    save: keep,
    start: (s) => start(s),
    resume: saved?.moves.length ? () => start(saved.setup, saved.moves, saved) : undefined,
  })
  scrollTo(0, 0)
}

function start(setup: Setup, moves: string[] = [], saved?: Saved) {
  close()
  const help = prefs().help && !(setup.w.bot && setup.b.bot)
  let game: Game
  try {
    game = new Game(setup, engine, (f, r) => maia.policy(f, r), moves, undefined, undefined,
      { human: () => (maia.ready ? (f, r) => maia.policy(f, r) : undefined), slip: help ? slip : undefined, saved })
  } catch {
    localStorage.removeItem('game') // unreadable save
    return home()
  }
  // Bots that study people borrow Maia quietly, if it's already here. They cope without it.
  if ([setup.w, setup.b].some((p) => p.bot && botById(p.bot)?.studiesPeople)) maia.load(false).catch(() => {})
  close = tableScreen(root, game, {
    leave: home,
    rematch: () => start(setup),
    next: (bot) => {
      keep({ ...prefs(), mode: 'play', foe: bot })
      if (bot === 'maia' && !maia.ready) return home() // it may need downloading first
      const swap = (p: Setup['w']) => (p.bot ? { ...p, bot } : p)
      start({ w: swap(setup.w), b: swap(setup.b) })
    },
    changed: () => (game.result ? localStorage.removeItem('game') : write('game', { ...game.saved, levels: LEVELS.length })),
  }, help)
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
  }, () => {}) // offline, or closed half way: the next visit tries again
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadOne && root.querySelector('.setup')) location.reload() })
}
