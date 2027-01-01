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
  await p.click('[data-mode=watch]'); await p.click('[data-bot=berserk]'); await p.click('[data-slot=b]'); await p.click('[data-bot=draw]'); await shot('watch')
  await p.click('[data-go]'); await p.click('[data-speed=Fast]')
  await p.waitForFunction(() => document.querySelectorAll('.moves button').length >= 12, null, { timeout: 30000 })
  await shot('game')
  const o = await p.evaluate(() => [document.documentElement.scrollWidth - innerWidth, document.documentElement.scrollHeight - innerHeight])
  console.log(name, 'overflow x/y on the board screen:', o.join('/'))
  await b.close()
}
await Promise.all([
  run('pc', chromium, { viewport: { width: 1280, height: 800 } }),
  run('pcdark', chromium, { viewport: { width: 1280, height: 800 }, colorScheme: 'dark' }),
  run('iphone', webkit, { ...devices['iPhone 15'] }),
  run('iphonedark', webkit, { ...devices['iPhone SE (3rd gen)'], colorScheme: 'dark' }),
])
