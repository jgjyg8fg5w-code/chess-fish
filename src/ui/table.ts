import { Chessground } from '@lichess-org/chessground'
import type { Api } from '@lichess-org/chessground/api'
import type { Key } from '@lichess-org/chessground/types'
import type { Color, Move, PieceSymbol, Square } from 'chess.js'
import { banter, type Moment } from '../banter'
import { botById } from '../bots'
import { TIPS, danger, ending, highlights, hint, type Highlight, type Hint } from '../coach'
import { Game, SPEEDS, rankOf, type Speed } from '../game'
import { VALUE, board } from '../position'
import { keepAwake, knock, share } from '../native'
import { caught, next } from '../pond'
import { addResult } from '../record'
import { fish, icon, person, stars as starRow } from './fish'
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

/** What a move gives the bot to talk about. */
function momentOf(m: Move, yours: boolean): Moment | null {
  const took = m.captured && { kind: yours ? 'youCapture' : 'iCapture', piece: m.captured } as Moment
  if (m.promotion) return { kind: yours ? 'youPromote' : 'iPromote' }
  if (took && VALUE[m.captured!] >= 3) return took
  if (m.san.endsWith('+')) return { kind: yours ? 'youCheck' : 'iCheck' }
  return took || (yours && (m.isKingsideCastle() || m.isQueensideCastle()) ? { kind: 'youCastle' } : null)
}
/** How many times each piece's tip is worth showing. */
const TIP_TIMES = 3
/** How long someone can think before the bot says something, and how often it does. */
const SLOW = { ms: 60000, times: 2 }

export function tableScreen(root: HTMLElement, game: Game, h: { leave(): void; rematch(): void; next(bot: string): void; changed(): void }, help = false) {
  const me: Color = game.setup.b.bot === null ? 'b' : 'w'
  const foe = game.setup[me === 'w' ? 'b' : 'w'], rival = foe.bot!
  let bottom: Color = me
  let view: number | null = null // a past ply being looked at, or null for live
  const evalKey = game.watching ? 'evalWatch' : 'evalPlay'
  let showEval = (localStorage.getItem(evalKey) ?? (game.watching ? '1' : '0')) === '1'
  let promo: { from: string; to: string } | null = null
  let toast = ''
  let counted = false
  let heard = game.pos.moves.length
  let muted = localStorage.getItem('muted') === '1'

  // The helping hand
  let tip = ''
  let hinted: (Hint & { moves: number; shown: boolean }) | null = null
  let asking = false
  // The bot's side of the conversation
  let talk = ''
  const recent: string[] = []
  let slows = 0, slowTimer: ReturnType<typeof setTimeout> | undefined
  // The ending
  let prize: ReturnType<typeof caught> | null = null
  let looks: Highlight[] = []
  let look: number | null = null

  root.innerHTML = `
  <main class="table${help ? ' help' : ''}">
    <section class="arena">
      <div class="strip" data-strip="top"></div>
      <div class="boardrow"><div class="evalbar" hidden><i></i><b></b></div><div class="boardbox"><div class="cg"></div><div class="promo" hidden></div></div></div>
      <div class="strip" data-strip="bottom"></div>
    </section>
    <aside>
      <div class="top"><button class="quiet iconed" data-act="home">${icon('home')}All fish</button><div class="extras"></div></div>
      <div class="stage">
        <div class="record"><div class="looks"></div><ol class="moves" aria-label="Moves" tabindex="0"></ol></div>
        <div class="end"><div class="bubbles" aria-hidden="true"></div><div class="said" role="status"></div><div class="acts"></div></div>
      </div>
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
    drawable: { enabled: false, brushes: { lock: { key: 'lock', color: '#ff5a36', opacity: .85, lineWidth: 9 }, threat: { key: 'threat', color: '#ff5a36', opacity: .85, lineWidth: 9 }, help: { key: 'help', color: '#0a6b58', opacity: .85, lineWidth: 9 } } as never },
    movable: { free: false, showDests: true, events: { after: onDrop } },
    premovable: { enabled: !game.watching, showDests: true },
    draggable: { showGhost: false },
    events: { select: help ? onSelect : undefined },
  })

  /** The first few times a piece is picked up, say how it moves. */
  let held: Key | undefined
  function onSelect() {
    const sq = cg.state.selected
    if (sq === held) return
    held = sq
    const piece = sq && game.humanToMove && view === null ? game.chess.get(sq as Square) : undefined
    const was = tip
    tip = piece?.color === me && seen(piece.type) ? TIPS[piece.type] : ''
    if (tip !== was) paint()
  }
  function seen(p: PieceSymbol) {
    let times: Record<string, number> = {}
    try { times = JSON.parse(localStorage.getItem('tips')!) ?? {} } catch { /* start again */ }
    if ((times[p] ?? 0) >= TIP_TIMES) return false
    localStorage.setItem('tips', JSON.stringify({ ...times, [p]: (times[p] ?? 0) + 1 }))
    return true
  }

  /** First the piece and the reason, then the move itself. */
  async function showHint() {
    if (!game.humanToMove || asking) return
    view = null
    if (hinted) { hinted.shown = true; return paint() }
    asking = true
    paint()
    const at = game.pos
    const found = await game.ask((search) => hint(search, at))
    asking = false
    if (!root.contains(list)) return
    if (found) {
      hinted = { ...found, moves: game.pos.moves.length, shown: false }
      game.helped = true
      say({ kind: 'hint' })
      h.changed()
    } else if (game.pos === at) flash('No hint for this one')
    paint()
  }
  function flash(text: string) {
    toast = text
    paint()
    setTimeout(() => { if (toast === text) toast = ''; if (root.contains(list)) paint() }, 3000)
  }

  function say(m: Moment | null) {
    if (!help || !m) return
    const line = banter(rival, m, recent)
    if (!line) return
    talk = line
    recent.push(line)
    if (recent.length > 8) recent.shift()
  }
  /** The bot reacts to your move straight away, and to its own only if that's bigger news. */
  function chat() {
    const moves = game.chess.history({ verbose: true }), last = moves.at(-1)!
    if (last.color === me) { talk = ''; return game.result ? undefined : say(momentOf(last, true)) }
    const yours = moves.at(-2), news = momentOf(last, false)
    if (talk && !(news && ['iPromote', 'iCheck'].includes(news.kind))) return
    if (news) return say(news)
    if (yours?.captured && VALUE[yours.captured] >= 3) say({ kind: 'youShine' }) // and it got away with it
  }
  function waitForYou() {
    clearTimeout(slowTimer)
    if (!help || !game.humanToMove || slows >= SLOW.times) return
    slowTimer = setTimeout(() => {
      if (document.hidden) return
      slows++
      say({ kind: 'slow' })
      paint()
    }, SLOW.ms)
  }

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
    const own = game.notes[c]
    // What Premove Fish has committed to matters more than chat.
    const chatting = p.bot && talk && (game.result || !own.startsWith('Premove'))
    const note = !p.bot ? (turn && live && !game.slip ? 'Your move' : '') : chatting ? talk : turn && game.thinking && !own.startsWith('Premove locked') ? 'Thinking' : own
    const lead = game.material * (c === 'w' ? 1 : -1)
    return `<span class="face ${turn ? 'turn' : ''}">${p.bot ? fish(p.bot) : person}</span><span class="who">${describe(p)}${live && lead > 0 ? ` <i>+${lead}</i>` : ''}</span><span class="note${chatting ? ' talk' : ''}" aria-live="polite">${note}</span>`
  }

  const winner = () => (game.result!.score === '1/2-1/2' ? null : game.result!.score === '1-0' ? 'w' : 'b')
  const verdict = () => {
    const won = winner()
    return !help || !won ? game.result!.text : prize?.first ? `You caught ${botById(rival)!.name}` : won === me ? 'You win by checkmate' : `${botById(rival)!.name} wins by checkmate`
  }

  /** The one place for words: trouble, a slip, the ending, a hint, a tip or a passing note, in that order. */
  function words(): { state: string; said: string; acts: string } {
    const act = (name: string, label: string, cls = 'primary') => `<button class="${cls}" data-act="${name}">${label}</button>`
    if (game.error) return { state: 'end', said: `<strong>${game.error}</strong>`, acts: act('retry', 'Try again') }
    if (game.slip) return { state: 'slip', said: `<p>${game.slip.text}</p>`, acts: act('takeback', 'Take it back') + act('keep', 'Keep it', 'plain') }
    if (game.result) {
      const why = look !== null ? looks[look].text : help ? ending(game.chess, me) : ''
      const won = !game.watching && winner() === me, then = prize?.first && won ? next() : null
      const again = game.watching ? 'Run it again' : 'Rematch'
      return {
        state: 'end',
        said: `<strong>${verdict()}${won && prize ? starRow(prize.stars) : ''}</strong>${!help && won && prize?.first ? `<p>You caught ${botById(rival)!.name}.</p>` : ''}${why ? `<p>${why}</p>` : ''}`,
        acts: then ? act('next', `Next: ${botById(then)!.name}`) + act('rematch', again, 'plain') : act('rematch', again),
      }
    }
    const line = hinted ? hinted.why : tip || toast
    return { state: line ? 'line' : '', said: line ? `<p>${line}</p>` : '', acts: '' }
  }
  const put = (el: HTMLElement, html: string) => { if (el.dataset.html !== html) { el.dataset.html = html; el.innerHTML = html } }

  /** Rings under pieces in danger, and under the piece a hint is about. */
  let ringed = ''
  function paintRings(live: boolean) {
    const rings = new Map<Key, string>()
    if (help && live && game.humanToMove) for (const sq of danger(game.chess, me)) rings.set(sq as Key, 'danger')
    if (hinted && live) rings.set(hinted.uci.slice(0, 2) as Key, 'helped')
    const key = [...rings].join()
    if (key === ringed) return
    ringed = key
    cg.set({ highlight: { custom: rings } })
  }
  const arrow = (uci: string, brush: string) => ({ orig: uci.slice(0, 2) as Key, dest: uci.slice(2, 4) as Key, brush })

  let painted = ''
  function paint() {
    const n = game.pos.moves.length
    if (hinted && (hinted.moves !== n || !game.humanToMove)) hinted = null
    if (view !== null && view >= n) view = null
    const ply = view ?? n
    const c = view === null ? game.chess : board({ moves: game.pos.moves.slice(0, ply) })
    const last = game.pos.moves[ply - 1]
    const human = !game.watching && !game.result && view === null && !game.error && !game.slip
    const key = [ply, n, view, bottom, game.result?.text, game.humanToMove, last, game.error, !!game.slip].join()
    if (key !== painted) {
      painted = key
      promo = null
      if (tip || held) { tip = ''; held = undefined }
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
    cg.setAutoShapes(lock ? [arrow(lock, 'lock')] : view !== null ? [] : game.slip?.reply ? [arrow(game.slip.reply, 'threat')] : hinted?.shown ? [arrow(hinted.uci, 'help')] : [])
    paintRings(view === null)
    put($('[data-strip=top]'), strip(bottom === 'w' ? 'b' : 'w'))
    put($('[data-strip=bottom]'), strip(bottom))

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

    const { state, said, acts: choices } = words()
    const was = $('.end').offsetHeight + $('.looks').offsetHeight
    $('.table').dataset.state = state
    put($('.said'), said)
    swap($('.looks'), looks.map((l, i) => `<button data-look="${i}" aria-pressed="${i === look}">${l.title}</button>`).join(''))
    swap($('.acts'), choices)

    const btn = (act: string, ic: string, label: string, off = false, pressed?: boolean) =>
      `<button data-act="${act}" title="${label}" ${off ? (act === 'hint' ? 'aria-disabled="true"' : 'disabled') : ''} ${pressed === undefined ? '' : `aria-pressed="${pressed}"`}>${icon(ic)}<span>${label}</span></button>`
    const sound = btn('sound', muted ? 'mute' : 'sound', 'Sound', false, !muted), save = btn('export', 'share', 'Export', n === 0)
    const controls = [
      help ? btn('hint', 'hint', hinted && !hinted.shown ? 'Show' : 'Hint', !game.humanToMove || !!hinted?.shown, !!hinted || asking) : '',
      help ? btn('undo', 'undo', 'Undo', n === 0 || (me === 'b' && n === 1)) : '',
      btn('back', 'back', 'Back', ply === 0),
      btn('fwd', 'fwd', 'Next', view === null),
      game.watching ? btn('pause', game.paused ? 'play' : 'pause', game.paused ? 'Resume' : 'Pause', !!game.result)
        : help ? '' : btn('undo', 'undo', 'Undo', n === 0 || (me === 'b' && n === 1)),
      btn('flip', 'flip', 'Flip'),
      btn('eval', 'bar', evalLabel, false, showEval),
      ...(help ? [] : [sound, save]),
    ].join('')
    swap($('.controls'), controls)
    if (help) swap($('.extras'), sound + save)
    if ($('.end').offsetHeight + $('.looks').offsetHeight !== was) showCurrent()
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
    if (!sel) return
    const same = el.querySelector<HTMLElement>(`[data-${sel[0]}="${sel[1]}"]:not(:disabled)`)
    ;(same ?? $('.controls button:not(:disabled)'))?.focus()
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
    showCurrent()
  }
  /** Keeps the current move in sight. On phones the highlights scroll along with the moves. */
  function showCurrent() {
    const cur = $('.moves [aria-current]')
    if (!cur) return
    for (const box of [$('.moves'), $('.record')]) {
      const a = cur.getBoundingClientRect(), b = box.getBoundingClientRect()
      box.scrollTop += a.top - b.top - b.height / 2
      box.scrollLeft += a.left - b.left - b.width / 2
    }
    if (look !== null) $('.record').scrollLeft = 0
  }

  const go = (to: number) => {
    const n = game.pos.moves.length
    view = to >= n ? null : Math.max(0, to)
    look = null
    paint()
  }
  /** Opens a highlight at its position, or closes it again. */
  const openLook = (i: number) => {
    const close = look === i
    look = close ? null : i
    view = close || looks[i].ply >= game.pos.moves.length ? null : looks[i].ply
    paint()
    $('.record').scrollLeft = 0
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
    flash('Saved as chess-fish.pgn')
  }
  const list = $('.moves')

  const rewind = (back: () => void) => {
    view = look = null
    looks = []
    talk = ''
    say({ kind: 'takeback' })
    cg.cancelPremove()
    back()
  }
  const acts: Record<string, () => void> = {
    home: h.leave, rematch: h.rematch, retry: () => void game.run(),
    back: () => step(-1), fwd: () => step(1),
    undo: () => rewind(() => game.undo()), takeback: () => rewind(() => game.takeBack()),
    keep: () => { view = null; if (game.slip) say({ kind: 'youSlip' }); game.keep() },
    hint: () => void showHint(), next: () => { const to = next(); if (to) h.next(to) },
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
    else if (d.look) openLook(+d.look)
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
  let finished = !!game.result // an old game opened at its end has been counted already
  function finish(won: Color | null) {
    talk = ''
    say({ kind: !won ? 'draw' : won === me ? 'youWin' : 'iWin' })
    if (won === me) {
      prize = caught({ bot: rival, level: rankOf(foe), helped: game.helped })
      if (help) $('.bubbles').innerHTML = Array.from({ length: 14 }, (_, i) =>
        `<i style="left:${(i * 37 + 9) % 97}%;--s:${6 + (i * 5) % 14}px;--d:${(i * 7) % 10 / 10}s"></i>`).join('')
    }
    if (help && !muted) knock(won !== me ? 'end' : prize!.first ? 'catch' : 'win')
    if (counted) return
    counted = true
    addResult(rival, !won ? 'd' : won === me ? 'w' : 'l')
  }
  game.onEnd = () => {
    if (!help) return
    void game.ask((search) => highlights(search, game.pos.moves, me)).then((found) => {
      if (!found || !root.contains(list)) return
      looks = found
      paint()
      if (view === null) $('.record').scrollLeft = 0
    })
  }
  game.onChange = () => {
    const n = game.pos.moves.length
    if (n > heard && !muted) {
      const last = game.chess.history().at(-1)!
      if (!game.result || !help) knock(game.result ? 'end' : game.chess.inCheck() ? 'check' : last.includes('x') ? 'capture' : 'move')
    }
    if (n > heard && !game.watching) chat()
    if (game.slip) cg.cancelPremove()
    heard = n
    if (!game.result) finished = false
    else if (!game.watching && !finished) {
      finished = true
      finish(winner())
    }
    waitForYou()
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
  if (!game.pos.moves.length) say({ kind: 'start' })
  paint()
  waitForYou()
  void game.run()
  return () => { clearTimeout(slowTimer); removeEventListener('keydown', keys); game.onChange = game.onEnd = () => {}; game.stop(); keepAwake(false); document.removeEventListener('visibilitychange', visibility); cg.destroy() }
}
