// Plays the built app in Chrome and WebKit. Usage: node scripts/e2e.mjs [url]
import { chromium, webkit, devices } from 'playwright-core'
import assert from 'node:assert/strict'
const URL_ = process.argv[2] ?? 'http://localhost:4317/chess-fish/'

async function session(name, type, opts, body) {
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
  await p.click('[data-bot=mirror]'); await p.click('[data-go]')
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
const pc = { viewport: { width: 1280, height: 800 } }, phone = devices['iPhone 15']
await Promise.all([
  session('PC play', chromium, pc, playing),
  session('iPhone play', webkit, phone, playing),
  session('PC premove', chromium, pc, premove),
  session('iPhone premove', webkit, phone, premove),
  session('PC Maia then offline', chromium, pc, offline(false)),
  session('iPhone Maia', webkit, phone, offline(true)),
  session('Maia download failing', chromium, pc, maiaFails),
])
