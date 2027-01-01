// Plays the built app in Chrome and WebKit. Usage: node scripts/e2e.mjs [url] [part of a session’s name]
import { chromium, webkit, devices } from 'playwright-core'
import assert from 'node:assert/strict'
const URL_ = process.argv[2] ?? 'http://localhost:4317/chess-fish/', only = process.argv[3]

async function session(name, type, opts, body) {
  if (only && !name.includes(only)) return
  const b = await type.launch(), c = await b.newContext(opts), p = await c.newPage(), errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  const t = Date.now()
  try { await body(p, c); assert.deepEqual(errors, []); console.log(`ok   ${name} (${((Date.now() - t) / 1000).toFixed(0)}s)`) }
  catch (e) { process.exitCode = 1; console.log(`FAIL ${name}: ${e.message.slice(0, 400)}`); await p.screenshot({ path: `shots/fail-${name.replace(/\W+/g, '-')}.png` }) }
  await b.close()
}
const square = async (p, sq, black) => {
  const r = await p.locator('cg-board').boundingBox(), s = r.width / 8
  let f = sq.charCodeAt(0) - 97, k = 8 - +sq[1]
  if (black) { f = 7 - f; k = 7 - k }
  await p.mouse.click(r.x + (f + .5) * s, r.y + (k + .5) * s)
}
const mv = async (p, u, black) => { await square(p, u.slice(0, 2), black); await square(p, u.slice(2), black) }
const plies = (p) => p.locator('.moves button').count()
const waitPlies = (p, n) => p.waitForFunction((n) => document.querySelectorAll('.moves button').length >= n, n, { timeout: 20000 })
const save = (p, setup, moves) => p.evaluate((g) => localStorage.setItem('game', g), JSON.stringify({ setup, moves: moves.split(' ') }))
const pl = (bot) => ({ bot, strength: 10, rating: 1500, level: 2 })
// White pawn reaches b7 and can take a8.
const PROMO = 'a2a4 b7b5 a4b5 a7a6 b5a6 g7g6 a6a7 g6g5 h2h3 g5g4'

const playing = async (p) => {
  await p.goto(URL_)
  await p.click('[data-help]'); await p.click('[data-bot=mirror]'); await p.click('[data-go]')
  await mv(p, 'e2e4'); await waitPlies(p, 2)
  assert.equal(await p.locator('.moves button').nth(1).innerText(), 'e5')
  await p.click('[data-act=back]'); await p.click('[data-act=fwd]')
  await mv(p, 'g1f3'); await waitPlies(p, 4)
  await p.click('[data-act=undo]')
  assert.equal(await plies(p), 2)
  await p.click('[data-act=flip]'); await mv(p, 'd2d4', true); await waitPlies(p, 4)
  await p.reload()
  await p.click('[data-resume]'); assert.equal(await plies(p), 4)
  // Promotion, including backing out of the picker.
  await p.click('[data-act=home]')
  await save(p, { w: pl(null), b: pl('greedy') }, PROMO)
  await p.reload(); await p.click('[data-resume]')
  await mv(p, 'a7b8'); await p.click('[data-promo=n]'); await waitPlies(p, 11)
  assert.match(await p.locator('.moves button').nth(10).innerText(), /b8=N/)
}
const premove = async (p) => {
  await p.goto(URL_)
  await p.click('[data-help]')
  await p.click('[data-bot=premove]'); await p.click('[data-colour=b]'); await p.click('[data-go]')
  await waitPlies(p, 1)
  await p.getByText('Premove locked in').waitFor({ timeout: 8000 })
  await mv(p, 'a7a6', true); await waitPlies(p, 3)
  assert.match(await p.locator('[data-strip=top] .note').innerText(), /Premove/)
}
const offline = (viaBlock) => async (p, c) => {
  await p.goto(URL_)
  await p.evaluate(() => navigator.serviceWorker.ready)
  await p.click('[data-bot=maia]'); await p.click('[data-go]')
  await p.locator('.table').waitFor({ timeout: 90000 })
  await mv(p, 'e2e4'); await waitPlies(p, 2)
  assert.match(await p.locator('[data-strip=top] .note').innerText(), /% move at 1200/)
  if (viaBlock) return // WebKit's test build can't reload offline
  await c.setOffline(true)
  await p.reload()
  await p.click('[data-go]'); await p.locator('.table').waitFor({ timeout: 20000 })
  await mv(p, 'd2d4'); await waitPlies(p, 2)
  await p.click('[data-act=home]'); await p.click('[data-bot=brilliant]'); await p.click('[data-go]')
  await mv(p, 'd2d4'); await waitPlies(p, 2)
}
const maiaFails = async (p) => {
  await p.route('**/maia/**', (r) => r.abort())
  await p.goto(URL_)
  await p.click('[data-bot=maia]'); await p.click('[data-go]')
  await p.getByRole('alert').waitFor({ timeout: 15000 })
  await p.click('[data-bot=drunk]'); await p.click('[data-go]')
  await mv(p, 'e2e4'); await waitPlies(p, 2)
}
// White's queen on h5 is under attack, then White has mate on f7.
const ATTACKED = 'e2e4 e7e5 d1h5 g8f6', MATE = 'e2e4 e7e5 d1h5 b8c6 f1c4 g8f6'
const resume = async (p, bot, moves) => { await save(p, { w: pl(null), b: pl(bot) }, moves); await p.goto(URL_); await p.click('[data-resume]'); await p.locator('cg-board piece').first().waitFor() }
const state = (p, s) => p.locator(`.table[data-state="${s}"]`).waitFor({ timeout: 15000 })
/** Where the board is, after checking that nothing overlaps it or runs off the screen. */
const frame = (p) => p.evaluate(() => {
  const r = (s) => document.querySelector(s).getBoundingClientRect(), b = r('.cg'), e = r('.end'), c = r('.controls')
  if (document.documentElement.scrollHeight > innerHeight || document.documentElement.scrollWidth > innerWidth) throw Error('the page scrolls')
  if (c.bottom > innerHeight + 1 || (e.height && e.bottom > c.top + 1)) throw Error('the controls are covered')
  if (e.height && e.top < b.bottom - 1 && e.left < b.right) throw Error('words cover the board')
  return [b.x, b.y, b.width].join()
})
const helping = async (p) => {
  await p.goto(URL_)
  assert.equal(await p.locator('[data-bot=worst]').getAttribute('aria-pressed'), 'true')
  assert.equal(await p.locator('[data-help]').getAttribute('aria-checked'), 'true')
  await p.click('[data-go]'); await p.locator('.table.help').waitFor()
  await resume(p, 'brilliant', ATTACKED); await state(p, '')
  const still = await frame(p), same = async () => assert.equal(await frame(p), still)
  await p.locator('cg-board square.danger').first().waitFor()
  await square(p, 'b1'); await state(p, 'line'); await same()
  assert.match(await p.locator('.said').innerText(), /^Knights/)
  // A hint: the piece and a reason, then the move.
  await p.click('[data-act=hint]'); await p.locator('cg-board square.helped').waitFor({ timeout: 15000 })
  assert.equal(await p.locator('.cg-shapes line').count(), 0); await same()
  await p.click('[data-act=hint]'); await p.locator('.cg-shapes line').waitFor({ state: 'attached' }); await same()
  // A slip taken back, however hard the button is hit.
  await mv(p, 'a2a3'); await state(p, 'slip'); await same()
  assert.match(await p.locator('.said').innerText(), /queen on h5/)
  await p.locator('.cg-shapes line').waitFor({ state: 'attached' })
  await p.locator('[data-act=takeback]').dblclick().catch(() => {}); await state(p, '')
  assert.equal(await plies(p), 4); await same()
  // The same again, closed halfway, then kept.
  await mv(p, 'a2a3'); await state(p, 'slip')
  await p.reload(); await p.click('[data-resume]'); await state(p, 'slip'); assert.equal(await plies(p), 5)
  await p.click('[data-act=keep]'); await waitPlies(p, 6); assert.equal(await plies(p), 6)
  // Premove Fish stays committed.
  await resume(p, 'premove', ATTACKED); await p.getByText('Premove locked in').waitFor({ timeout: 15000 })
  const lock = () => p.evaluate(() => JSON.stringify(JSON.parse(localStorage.getItem('game')).lock))
  const was = await lock(); assert.match(was, /uci/)
  await mv(p, 'a2a3'); await state(p, 'slip'); assert.equal(await lock(), was)
  await p.click('[data-act=takeback]'); await p.getByText('Premove locked in').waitFor(); assert.equal(await lock(), was)
}
const winning = async (p) => {
  await p.goto(URL_)
  await resume(p, 'greedy', MATE); const still = await frame(p)
  await mv(p, 'h5f7'); await p.getByText('You caught Greedy Fish').waitFor()
  assert.equal(await frame(p), still)
  await p.locator('[data-look]').first().waitFor({ timeout: 20000 }); assert.equal(await frame(p), still)
  for (const open of ['true', 'false']) {
    await p.locator('[data-look]').first().click()
    assert.equal(await p.locator('[data-look]').first().getAttribute('aria-pressed'), open); assert.equal(await frame(p), still)
  }
  await p.click('[data-act=next]'); await p.getByText('No moves yet').waitFor()
  assert.match(await p.locator('[data-strip=top]').innerText(), /Worstfish/)
  await p.click('[data-act=home]')
  await p.getByText('1 of 12 caught').waitFor(); assert.equal(await p.locator('[data-bot=greedy] .stars').count(), 1)
}
const unhelped = async (p) => {
  await p.goto(URL_); await p.click('[data-help]')
  await resume(p, 'brilliant', ATTACKED)
  assert.equal((await p.locator('.controls').innerText()).replace(/\s+/g, ' ').trim(), 'Back Next Undo Flip Eval Sound Export')
  await square(p, 'b1'); await p.waitForTimeout(300)
  assert.equal(await p.locator('.table').getAttribute('data-state'), '')
  assert.equal(await p.locator('cg-board square.danger').count(), 0)
  await mv(p, 'a2a3'); await waitPlies(p, 6)
  await resume(p, 'greedy', MATE); const still = await frame(p)
  await mv(p, 'h5f7'); await p.getByText('White wins by checkmate').waitFor(); assert.equal(await frame(p), still)
  await p.waitForTimeout(1500); assert.equal(await p.locator('[data-look], .bubbles i').count(), 0)
}
const se = { ...devices['iPhone SE (3rd gen)'], viewport: { width: 375, height: 667 } }, sideways = { ...se, viewport: { width: 667, height: 375 } }
const pc = { viewport: { width: 1280, height: 800 } }, phone = devices['iPhone 15']
const jobs = [
  ['PC play', chromium, pc, playing],
  ['iPhone play', webkit, phone, playing],
  ['PC premove', chromium, pc, premove],
  ['iPhone premove', webkit, phone, premove],
  ['PC Maia then offline', chromium, pc, offline(false)],
  ['iPhone Maia', webkit, phone, offline(true)],
  ['Maia download failing', chromium, pc, maiaFails],
  ['PC help', chromium, pc, helping], ['iPhone SE help', webkit, se, helping], ['sideways help', webkit, sideways, helping],
  ['PC win', chromium, pc, winning], ['iPhone SE win', webkit, se, winning], ['sideways win', webkit, sideways, winning],
  ['PC without help', chromium, pc, unhelped], ['iPhone SE without help', webkit, se, unhelped],
]
// Two at a time: each one runs a chess engine.
await Promise.all([0, 1].map(async () => { for (let j; (j = jobs.shift());) await session(...j) }))
