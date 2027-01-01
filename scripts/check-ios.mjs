// Runs ios/check.js on the iPhone build in WebKit, with the app's bridge faked and storage removed.
import { webkit, devices } from 'playwright-core'
import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
const types = { js: 'text/javascript', html: 'text/html', css: 'text/css', wasm: 'application/wasm' }
const srv = createServer((q, r) => {
  const f = q.url === '/' ? '/index.html' : q.url.split('?')[0]
  try { const d = readFileSync('ios/web' + f); r.setHeader('content-type', types[f.split('.').pop()] ?? 'application/octet-stream'); r.end(d) }
  catch { r.statusCode = 404; r.end() }
}).listen(4320)
const b = await webkit.launch(), p = await (await b.newContext(devices['iPhone 15'])).newPage()
await p.addInitScript(() => {
  window.sent = []
  Object.defineProperty(window, 'webkit', { value: { messageHandlers: { fish: { postMessage: (m) => window.sent.push(m) } } } })
  Object.defineProperty(window, 'caches', { value: undefined })
})
await p.goto('http://localhost:4320/')
try {
  console.log(await p.evaluate(`(async () => {${readFileSync('ios/check.js', 'utf8')}})()`))
  await p.click('[data-act=export]')
  console.log('bridge:', await p.evaluate(() => [...new Set(window.sent.map((m) => Object.keys(m)[0]))].join(', ')))
} catch (e) { console.log('FAIL', e.message); process.exitCode = 1 }
await b.close(); srv.close()
