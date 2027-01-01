// Screenshots of each screen in Chrome (PC) and WebKit (iPhone). Usage: node scripts/shots.mjs [url]
import { chromium, webkit, devices } from 'playwright-core'
import { mkdirSync } from 'node:fs'
const URL_ = process.argv[2] ?? 'http://localhost:4317/chess-fish/'
mkdirSync('shots', { recursive: true })
async function run(name, type, opts) {
  const b = await type.launch(), c = await b.newContext(opts), p = await c.newPage()
  p.on('console', (m) => m.type() === 'error' && console.log(name, 'console:', m.text()))
  p.on('pageerror', (e) => console.log(name, 'pageerror:', e.message))
  const shot = (n) => p.screenshot({ path: `shots/${name}-${n}.png` })
  await p.goto(URL_)
  await p.waitForTimeout(500)
  await shot('home')
  // The helping hand: a slip, then a win.
  const click = async (sq) => { const r = await p.locator('cg-board').boundingBox(), s = r.width / 8; await p.mouse.click(r.x + (sq.charCodeAt(0) - 96.5) * s, r.y + (8.5 - sq[1]) * s) }
  const resume = async (moves) => {
    const pl = (bot) => ({ bot, strength: 10, rating: 1500, level: 2 })
    await p.evaluate((g) => localStorage.setItem('game', g), JSON.stringify({ setup: { w: pl(null), b: pl('greedy') }, moves: moves.split(' ') }))
    await p.goto(URL_); await p.click('[data-resume]'); await p.waitForTimeout(300)
  }
  await resume('e2e4 e7e5 d1h5 g8f6'); await p.click('[data-act=hint]'); await p.locator('cg-board square.helped').waitFor(); await p.click('[data-act=hint]'); await shot('hint')
  await click('a2'); await click('a3'); await p.locator('[data-act=keep]').waitFor(); await p.waitForTimeout(300); await shot('slip')
  await resume('e2e4 e7e5 d1h5 b8c6 f1c4 g8f6'); await click('h5'); await click('f7'); await p.waitForTimeout(900); await shot('win')
  await p.click('[data-act=home]'); await shot('pond')
  await p.click('[data-mode=watch]'); await p.click('[data-bot=berserk]'); await p.click('[data-slot=b]'); await p.click('[data-bot=draw]'); await shot('watch')
  await p.click('[data-go]'); await p.click('[data-speed=Fast]')
  await p.waitForFunction(() => document.querySelectorAll('.moves button').length >= 12, null, { timeout: 30000 })
  await shot('game')
  const o = await p.evaluate(() => [document.documentElement.scrollWidth - innerWidth, document.documentElement.scrollHeight - innerHeight])
  console.log(name, 'overflow x/y on the board screen:', o.join('/'))
  await b.close()
}
const se = { ...devices['iPhone SE (3rd gen)'], viewport: { width: 375, height: 667 } }
const jobs = [
  ['pc', chromium, { viewport: { width: 1280, height: 800 } }],
  ['pcdark', chromium, { viewport: { width: 1920, height: 1080 }, colorScheme: 'dark' }],
  ['iphone', webkit, { ...devices['iPhone 15'] }],
  ['iphonedark', webkit, { ...se, colorScheme: 'dark' }],
  ['sideways', webkit, { ...se, viewport: { width: 667, height: 375 } }],
  ['ipad', webkit, { ...devices['iPad (gen 7)'] }],
]
await Promise.all([0, 1].map(async () => { for (let j; (j = jobs.shift());) await run(...j) }))
