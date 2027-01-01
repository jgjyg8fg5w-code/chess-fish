import type { Color } from 'chess.js'
import { BOTS, LEVELS, MAX_STRENGTH, botById, strengthElo } from '../bots'
import type { Player, Setup } from '../game'
import type { Maia } from '../maia'
import { NATIVE } from '../native'
import { ORDER, next, stars, total } from '../pond'
import { historyOf } from '../record'
import { fish, stars as starRow } from './fish'

export interface Prefs {
  mode: 'play' | 'watch'
  foe: string
  colour: Color | 'r'
  w: string
  b: string
  strength: number
  rating: number
  level: number
  /** The helping hand: hints, a word before a big mistake, and so on. */
  help: boolean
}
export const DEFAULTS: Prefs = { mode: 'play', foe: 'brilliant', colour: 'w', w: 'brilliant', b: 'tricky', strength: 10, rating: 1200, level: 0, help: true }

export const describe = (p: Player) => {
  const b = p.bot && botById(p.bot)
  if (!b) return 'You'
  if (b.option === 'rating') return `${b.name} ${p.rating}`
  return b.name
}

export function setupScreen(root: HTMLElement, prefs: Prefs, maia: Maia, h: {
  save(p: Prefs): void
  start(s: Setup, mode: Prefs['mode']): void
  resume?: () => void
}) {
  let slot: Color = 'w'
  let busy: number | null = null
  let error = ''

  const player = (bot: string | null): Player => ({ bot, strength: prefs.strength, rating: prefs.rating, level: prefs.level })
  const picked = () => (prefs.mode === 'play' ? [prefs.foe] : [prefs.w, prefs.b])
  const active = () => (prefs.mode === 'play' ? prefs.foe : prefs[slot])

  const slider = (ids: string[]) => {
    let out = ''
    if (ids.includes('maia'))
      out += `<label class="range"><span>Maia’s rating</span><output>${prefs.rating}</output>
        <input type="range" data-opt="rating" min="600" max="2600" step="100" value="${prefs.rating}"></label>`
    if (ids.includes('stockfish'))
      out += `<label class="range"><span>Stockfish’s strength</span><output>${strengthText()}</output>
        <input type="range" data-opt="strength" min="1" max="${MAX_STRENGTH}" value="${prefs.strength}"></label>`
    if (ids.some((id) => botById(id)?.option === 'level'))
      out += radio('level', LEVELS.map((l, i) => [String(i), l]), String(prefs.level), 'How hard it plays')
    return out
  }
  /** What the three stars are for, with what this bot calls a proper game. */
  const starText = (id: string) => {
    const o = botById(id)?.option
    const proper = { level: 'at Club or above', rating: 'at 1500 or above', strength: `at ${strengthElo(4) ?? 'full'} or above`, '': '' }[o ?? '']
    return `Stars are for winning, winning without hints or take-backs${proper && `, and winning ${proper}`}.`
  }
  const strengthText = () => { const e = strengthElo(prefs.strength); return e ? `About ${e}` : 'Full' }

  const radio = (name: string, opts: [string, string][], cur: string, label: string) =>
    `<div class="seg" role="radiogroup" aria-label="${label}">${opts.map(([v, t]) =>
      `<button role="radio" aria-checked="${v === cur}" data-${name}="${v}">${t}</button>`).join('')}</div>`

  function render() {
    const bot = botById(active())!
    const focus = (document.activeElement as HTMLElement)?.dataset
    const key = focus && Object.entries(focus)[0]
    const play = prefs.mode === 'play', upNext = play ? next() : null, pond = total(), got = play ? stars(bot.id) : 0
    const needsMaia = picked().includes('maia') && !maia.ready
    root.innerHTML = `
    <main class="setup">
      <header><div><h1>Chess Fish</h1>${play ? `<p class="tally">${pond.caught ? `${pond.caught} of ${BOTS.length} caught` : `${BOTS.length} fish to catch`}</p>` : ''}</div>${radio('mode', [['play', 'Play'], ['watch', 'Watch']], prefs.mode, 'Mode')}</header>
      <ul class="bots${play ? ' pond' : ''}">${(play ? ORDER.map((id) => botById(id)!) : BOTS).map((b) => {
        const on = b.id === active()
        const tag = prefs.mode === 'watch' ? [prefs.w === b.id && 'White', prefs.b === b.id && 'Black'].filter(Boolean).join(' & ') : ''
        const won = play ? stars(b.id) : 0, sub = won ? starRow(won) : b.id === upNext ? `<em>${pond.caught ? 'Next' : 'Start here'}</em>` : ''
        return `<li><button class="bot${on ? ' on' : ''}${tag ? ' tagged' : ''}" data-bot="${b.id}" aria-pressed="${on}">${fish(b.id)}<span>${b.name}</span>${sub && `<span class="sub">${sub}</span>`}${tag ? `<em>${tag}</em>` : ''}</button></li>`
      }).join('')}</ul>
      <section class="panel" aria-label="Game setup">
        ${prefs.mode === 'watch' ? `<div class="versus">${(['w', 'b'] as Color[]).map((c) =>
          `<button data-slot="${c}" aria-pressed="${slot === c}"><small>${c === 'w' ? 'White' : 'Black'}</small>${botById(prefs[c])!.name}</button>`).join('')}</div><button class="quiet shuffle" data-shuffle>Surprise me</button>` : `<h2>${bot.name}</h2>`}
        <p class="blurb">${bot.blurb}</p>
        ${play && historyOf(bot.id) ? `<p class="hint">${historyOf(bot.id)}.${got && got < 3 ? ` ${starText(bot.id)}` : ''}</p>` : ''}
        ${slider(picked())}
        ${prefs.mode === 'play' ? radio('colour', [['w', 'White'], ['r', 'Random'], ['b', 'Black']], prefs.colour, 'Your colour') : ''}
        ${play ? `<button class="switch" role="switch" aria-checked="${prefs.help}" data-help><span>Helping hand<small>Hints and friendly warnings</small></span><i></i></button>` : ''}
        ${error ? `<p class="error" role="alert">${error}</p>` : ''}
        <div class="go">
          <button class="primary" data-go ${busy !== null ? 'disabled' : ''}>${busy !== null ? (known ? 'Waking Maia' : `Getting Maia ${Math.round(busy * 100)}%`) : needsMaia && !known ? 'Download Maia and start' : prefs.mode === 'play' ? 'Play' : 'Watch'}</button>
          ${h.resume ? '<button class="quiet" data-resume>Resume last game</button>' : ''}
        </div>
        ${needsMaia && !known && busy === null ? '<p class="hint">About 60 MB, once. Then it works offline.</p>' : ''}
      </section>
      <footer>Stockfish 19 and Maia-3. <a href="https://github.com/jgjyg8fg5w-code/chess-fish" target="_blank" rel="noopener">Source and licences</a></footer>
    </main>`
    if (key) root.querySelector<HTMLElement>(`[data-${key[0]}="${key[1]}"]`)?.focus({ preventScroll: true })
  }

  let known = NATIVE || localStorage.getItem('maia') === '1'

  async function go() {
    error = ''
    if (picked().includes('maia') && !maia.ready) {
      busy = known ? 1 : 0
      maia.onProgress = (v) => {
        busy = v
        const b = root.querySelector('[data-go]')
        if (b && !known) b.textContent = `Getting Maia ${Math.round(v * 100)}%`
      }
      render()
      try {
        await maia.load(true)
        localStorage.setItem('maia', '1')
        void navigator.storage?.persist?.()
      } catch (e) {
        console.error('Maia:', e)
        document.documentElement.dataset.fault = String(e)
        busy = null
        localStorage.removeItem('maia')
        known = NATIVE
        error = navigator.onLine || NATIVE ? 'Maia couldn’t load. Try again, or pick another fish.' : 'You’re offline, and Maia isn’t on this device yet. Pick another fish for now.'
        return render()
      }
      busy = null
    }
    if (!root.querySelector('.setup')) return
    if (prefs.mode === 'watch') return h.start({ w: player(prefs.w), b: player(prefs.b) }, 'watch')
    const me = prefs.colour === 'r' ? (Math.random() < 0.5 ? 'w' : 'b') : prefs.colour
    h.start(me === 'w' ? { w: player(null), b: player(prefs.foe) } : { w: player(prefs.foe), b: player(null) }, 'play')
  }

  root.onclick = (e) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>('button')
    if (!t || busy !== null) return
    const d = t.dataset
    if (d.mode) { prefs.mode = d.mode as Prefs['mode']; slot = 'w' }
    else if ('shuffle' in d) {
      const ids = BOTS.map((b) => b.id).filter((id) => id !== 'maia' || known || maia.ready)
      prefs.w = ids.splice(Math.floor(Math.random() * ids.length), 1)[0]
      prefs.b = ids[Math.floor(Math.random() * ids.length)]
    } else if (d.level) prefs.level = Number(d.level)
    else if ('help' in d) prefs.help = !prefs.help
    else if (d.slot) slot = d.slot as Color
    else if (d.colour) prefs.colour = d.colour as Prefs['colour']
    else if (d.bot) { if (prefs.mode === 'play') prefs.foe = d.bot; else prefs[slot] = d.bot }
    else if ('go' in d) return void go()
    else if ('resume' in d) return h.resume?.()
    else return
    error = ''
    h.save(prefs)
    render()
  }
  root.oninput = (e) => {
    const t = e.target as HTMLInputElement
    const opt = t.dataset.opt as 'rating' | 'strength'
    prefs[opt] = Number(t.value)
    t.parentElement!.querySelector('output')!.textContent = opt === 'rating' ? t.value : strengthText()
    h.save(prefs)
  }
  render()
}
