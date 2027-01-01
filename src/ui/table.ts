import { Chessground } from '@lichess-org/chessground'
import type { Api } from '@lichess-org/chessground/api'
import type { Key } from '@lichess-org/chessground/types'
import type { Color } from 'chess.js'
import { Game, SPEEDS, type Speed } from '../game'
import { board } from '../position'
import { keepAwake, knock, share } from '../native'
import { addResult } from '../record'
import { fish, icon, person } from './fish'
import { describe } from './setup'

/** Rank and file letters as a picture, so they sit on the board beneath the pieces. */
function coords(bottom: Color) {
  const at = (i: number) => (bottom === 'w' ? i : 7 - i)
  let t = ''
  for (let i = 0; i < 8; i++)
    t += `<text x='.6' y='${i * 100 / 8 + 3.2}'>${8 - at(i)}</text><text x='${(i + 1) * 100 / 8 - .6}' y='99' text-anchor='end'>${'abcdefgh'[at(i)]}</text>`
  return `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100' font-family='system-ui,sans-serif' font-size='2.4' font-weight='600' fill='#0f1e24' fill-opacity='.7'>${t}</svg>`)}")`
}

const side = (c: Color) => (c === 'w' ? 'white' : 'black')
const evalText = (v: number | undefined) =>
  v === undefined ? '' : Math.abs(v) > 29000 ? 'M' + Math.round((30000 - Math.abs(v)) / 10) : (v > 0 ? '+' : v < 0 ? '−' : '') + (Math.abs(v) / 100).toFixed(1)

export function tableScreen(root: HTMLElement, game: Game, h: { leave(): void; rematch(): void; changed(): void }) {
  const me: Color = game.setup.b.bot === null ? 'b' : 'w'
  let bottom: Color = me
  let view: number | null = null // a past ply being looked at, or null for live
  const evalKey = game.watching ? 'evalWatch' : 'evalPlay'
  let showEval = (localStorage.getItem(evalKey) ?? (game.watching ? '1' : '0')) === '1'
  let promo: { from: string; to: string } | null = null
  let toast = ''
  let counted = false
  let heard = game.pos.moves.length
  let muted = localStorage.getItem('muted') === '1'

  root.innerHTML = `
  <main class="table">
    <section class="arena">
      <div class="strip" data-strip="top"></div>
      <div class="boardrow"><div class="evalbar" hidden><i></i><b></b></div><div class="boardbox"><div class="cg"></div><div class="promo" hidden></div></div></div>
      <div class="strip" data-strip="bottom"></div>
    </section>
    <aside>
      <div class="top"><button class="quiet iconed" data-act="home">${icon('home')}All fish</button></div>
      <ol class="moves" aria-label="Moves" tabindex="0"></ol>
      <div class="end" role="status"></div>
      <div class="speed"></div>
      <div class="controls"></div>
    </aside>
  </main>`
  const $ = <T extends HTMLElement>(s: string) => root.querySelector<T>(s)!
  root.oninput = null

  const cg: Api = Chessground($('.cg'), {
    orientation: side(bottom),
    coordinates: false,
    animation: { duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 220 },
    highlight: { lastMove: true, check: true },
    drawable: { enabled: false, brushes: { lock: { key: 'lock', color: '#ff5a36', opacity: .85, lineWidth: 9 } } as never },
    movable: { free: false, showDests: true, events: { after: onDrop } },
    premovable: { enabled: !game.watching, showDests: true },
    draggable: { showGhost: false },
  })

  function onDrop(from: Key, to: Key) {
    if (game.needsPromotion(from, to)) { promo = { from, to }; return paintPromo() }
    game.move(from + to)
  }

  function paintPromo() {
    const box = $('.promo')
    box.hidden = !promo
    if (!promo) return
    const file = promo.to.charCodeAt(0) - 97
    const c = side(me)
    box.style.setProperty('--file', String(bottom === 'w' ? file : 7 - file))
    box.innerHTML = `<div class="cg-wrap">${[['q', 'queen'], ['n', 'knight'], ['r', 'rook'], ['b', 'bishop']].map(([k, n]) =>
      `<button data-promo="${k}" aria-label="Promote to ${n}"><piece class="${c} ${n}"></piece></button>`).join('')}</div>`
    box.querySelector('button')!.focus()
  }

  const strip = (c: Color) => {
    const p = game.setup[c]
    const live = view === null
    const turn = !game.result && game.chess.turn() === c && !game.paused
    const note = !p.bot ? (turn && live ? 'Your move' : '') : turn && game.thinking && !game.notes[c].startsWith('Premove locked') ? 'Thinking' : game.notes[c]
    const lead = game.material * (c === 'w' ? 1 : -1)
    return `<span class="face ${turn ? 'turn' : ''}">${p.bot ? fish(p.bot) : person}</span><span class="who">${describe(p)}${live && lead > 0 ? ` <i>+${lead}</i>` : ''}</span><span class="note" aria-live="polite">${note}</span>`
  }

  let painted = ''
  function paint() {
    const n = game.pos.moves.length
    if (view !== null && view >= n) view = null
    const ply = view ?? n
    const c = view === null ? game.chess : board({ moves: game.pos.moves.slice(0, ply) })
    const last = game.pos.moves[ply - 1]
    const human = !game.watching && !game.result && view === null && !game.error
    const key = [ply, n, view, bottom, game.result?.text, game.humanToMove, last, game.error].join()
    if (key !== painted) {
      painted = key
      promo = null
      paintPromo()
      cg.set({
        fen: c.fen(), orientation: side(bottom), turnColor: side(c.turn()), check: c.inCheck(),
        lastMove: last ? [last.slice(0, 2) as Key, last.slice(2, 4) as Key] : undefined,
        viewOnly: !human,
        movable: { color: human ? side(me) : undefined, dests: human ? (game.dests() as Map<Key, Key[]>) : new Map() },
      })
      if (!human) cg.cancelPremove()
      $('.boardbox').style.setProperty('--coords', coords(bottom))
      paintMoves(ply)
      if (human && game.humanToMove) setTimeout(() => cg.playPremove(), 0)
    }
    const lock = view === null ? game.commitment : null
    cg.setAutoShapes(lock ? [{ orig: lock.slice(0, 2) as Key, dest: lock.slice(2, 4) as Key, brush: 'lock' }] : [])
    $('[data-strip=top]').innerHTML = strip(bottom === 'w' ? 'b' : 'w')
    $('[data-strip=bottom]').innerHTML = strip(bottom)

    let evalLabel = 'Eval'
    const bar = $('.evalbar')
    bar.hidden = !showEval
    if (showEval) {
      let v: number | undefined
      for (let i = ply; i >= 0 && v === undefined; i--) v = game.evals[i]
      v ??= 0
      evalLabel = evalText(v)
      const pct = Math.abs(v) > 29000 ? (v > 0 ? 100 : 0) : 100 / (1 + Math.exp(-0.0037 * v))
      bar.style.setProperty('--w', `${pct}%`)
      bar.classList.toggle('flipped', bottom === 'b')
      bar.querySelector('b')!.textContent = evalText(v)
      bar.setAttribute('role', 'img')
      bar.setAttribute('aria-label', `Evaluation ${evalText(v)} for White`)
    }

    const end = $('.end')
    const html = game.error ? `<strong>${game.error}</strong><button class="primary" data-act="retry">Try again</button>`
      : game.result ? `<strong>${game.result.text}</strong><button class="primary" data-act="rematch">${game.watching ? 'Run it again' : 'Rematch'}</button>` : toast ? `<span>${toast}</span>` : ''
    if (end.innerHTML !== html) end.innerHTML = html

    const btn = (act: string, ic: string, label: string, off = false, pressed?: boolean) =>
      `<button data-act="${act}" ${off ? 'disabled' : ''} ${pressed === undefined ? '' : `aria-pressed="${pressed}"`}>${icon(ic)}<span>${label}</span></button>`
    const controls = [
      btn('back', 'back', 'Back', ply === 0),
      btn('fwd', 'fwd', 'Next', view === null),
      game.watching ? btn('pause', game.paused ? 'play' : 'pause', game.paused ? 'Resume' : 'Pause', !!game.result)
        : btn('undo', 'undo', 'Undo', n === 0 || (me === 'b' && n === 1)),
      btn('flip', 'flip', 'Flip'),
      btn('eval', 'bar', evalLabel, false, showEval),
      btn('sound', muted ? 'mute' : 'sound', 'Sound', false, !muted),
      btn('export', 'share', 'Export', n === 0),
    ].join('')
    swap($('.controls'), controls)
    if (game.watching)
      swap($('.speed'), `<div class="seg" role="radiogroup" aria-label="Speed">${Object.keys(SPEEDS).map((s) =>
        `<button role="radio" aria-checked="${s === game.speed}" data-speed="${s}">${s}</button>`).join('')}</div>`)
  }

  /** Redraws buttons without losing keyboard focus or swallowing a tap in progress. */
  function swap(el: HTMLElement, html: string) {
    if (el.dataset.html === html) return
    const f = document.activeElement as HTMLElement | null
    const sel = f && el.contains(f) ? Object.entries(f.dataset)[0] : null
    el.dataset.html = html
    el.innerHTML = html
    if (sel) el.querySelector<HTMLElement>(`[data-${sel[0]}="${sel[1]}"]`)?.focus()
  }

  function paintMoves(ply: number) {
    const san = game.chess.history()
    const list = $('.moves')
    let out = ''
    for (let i = 0; i < san.length; i += 2) {
      const mv = (j: number) => san[j] ? `<button data-ply="${j + 1}" ${j + 1 === ply ? 'aria-current="true"' : ''}>${san[j]}</button>` : ''
      out += `<li><span>${i / 2 + 1}</span>${mv(i)}${mv(i + 1)}</li>`
    }
    list.innerHTML = out || '<li class="none">No moves yet</li>'
    const cur = list.querySelector<HTMLElement>('[aria-current]')
    if (cur) {
      const a = cur.getBoundingClientRect(), b = list.getBoundingClientRect()
      list.scrollTop += a.top - b.top - b.height / 2
      list.scrollLeft += a.left - b.left - b.width / 2
    }
  }

  const go = (to: number) => {
    const n = game.pos.moves.length
    view = to >= n ? null : Math.max(0, to)
    paint()
  }
  const step = (d: number) => go((view ?? game.pos.moves.length) + d)

  async function exportPgn() {
    if (share(game.pgn())) return
    const file = new File([game.pgn()], 'chess-fish.pgn', { type: 'application/x-chess-pgn' })
    const text = game.pgn()
    try {
      if (matchMedia('(pointer: coarse)').matches && navigator.share) return await navigator.share({ title: 'Chess Fish game', text })
    } catch (e) {
      if ((e as Error).name === 'AbortError') return
    }
    const a = document.createElement('a')
    a.href = URL.createObjectURL(file)
    a.download = file.name
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 10000)
    toast = 'Saved as chess-fish.pgn'
    paint()
    setTimeout(() => { toast = ''; if (root.contains(list)) paint() }, 3000)
  }
  const list = $('.moves')

  const acts: Record<string, () => void> = {
    home: h.leave, rematch: h.rematch, retry: () => void game.run(),
    back: () => step(-1), fwd: () => step(1),
    undo: () => { view = null; cg.cancelPremove(); game.undo() },
    pause: () => { view = null; game.setPaused(!game.paused) },
    flip: () => { bottom = bottom === 'w' ? 'b' : 'w'; paint() },
    eval: () => { showEval = !showEval; localStorage.setItem(evalKey, showEval ? '1' : '0'); game.setEval(showEval); paint(); cg.redrawAll() },
    sound: () => { muted = !muted; localStorage.setItem('muted', muted ? '1' : '0'); if (!muted) knock('move'); paint() },
    export: () => void exportPgn(),
  }
  root.onclick = (e) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>('button')
    if (!t) {
      // Tapping outside the picker takes the promotion back.
      if (promo && (e.target as HTMLElement).closest('.promo')) { painted = ''; paint() }
      return
    }
    const d = t.dataset
    if (d.act) acts[d.act]()
    else if (d.ply) go(+d.ply)
    else if (d.speed) { game.speed = d.speed as Speed; localStorage.setItem('speed', d.speed); paint() }
    else if (d.promo && promo) { const u = promo.from + promo.to + d.promo; promo = null; paintPromo(); game.move(u) }
  }
  const keys = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement).closest('[role=radiogroup]')) return
    if (e.key === 'ArrowLeft') step(-1)
    else if (e.key === 'ArrowRight') step(1)
    else if (e.key === 'f') acts.flip()
    else if (e.key === 'Escape' && promo) { painted = ''; paint() }
    else return
    e.preventDefault()
  }
  addEventListener('keydown', keys)

  game.speed = (localStorage.getItem('speed') as Speed) in SPEEDS ? (localStorage.getItem('speed') as Speed) : 'Normal'
  game.onChange = () => {
    const n = game.pos.moves.length
    if (n > heard && !muted) {
      const last = game.chess.history().at(-1)!
      knock(game.result ? 'end' : game.chess.inCheck() ? 'check' : last.includes('x') ? 'capture' : 'move')
    }
    heard = n
    if (game.result && !game.watching && !counted) {
      counted = true
      const won = game.result.score === (me === 'w' ? '1-0' : '0-1')
      addResult(game.setup[me === 'w' ? 'b' : 'w'].bot!, game.result.score === '1/2-1/2' ? 'd' : won ? 'w' : 'l')
    }
    keepAwake(game.watching && !game.paused && !game.result)
    h.changed()
    paint()
  }
  // A watched game waits for you instead of playing on unseen.
  let dozed = false
  const visibility = () => {
    if (!game.watching || game.result) return
    if (document.hidden && !game.paused) { dozed = true; game.setPaused(true) }
    else if (!document.hidden && dozed) { dozed = false; game.setPaused(false) }
  }
  document.addEventListener('visibilitychange', visibility)
  game.setEval(showEval)
  paint()
  void game.run()
  return () => { removeEventListener('keydown', keys); game.onChange = () => {}; game.stop(); keepAwake(false); document.removeEventListener('visibilitychange', visibility); cg.destroy() }
}
