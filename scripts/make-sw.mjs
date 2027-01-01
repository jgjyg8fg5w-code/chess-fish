// Writes dist/sw.js with a hash of every app file, so a new build is a new cache.
// Maia's files are left out: they download on demand into their own cache.
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
const walk = (d) => readdirSync(d).flatMap((f) => (statSync(`${d}/${f}`).isDirectory() ? walk(`${d}/${f}`) : [`${d}/${f}`]))
// Vite copies ONNX Runtime's wasm here, but the worker is handed maia/ort.wasm instead.
readdirSync('dist/assets').filter((f) => f.startsWith('ort-wasm')).forEach((f) => rmSync(`dist/assets/${f}`))
const files = walk('dist').map((f) => f.slice(5)).filter((f) => !f.startsWith('maia/') && !/^(sw\.js|\.nojekyll|LICENSE)$/.test(f))
const hash = createHash('sha256')
files.forEach((f) => hash.update(f).update(readFileSync(`dist/${f}`)))
writeFileSync('dist/sw.js', `const CACHE='chess-fish-app-${hash.digest('hex').slice(0, 12)}'
const FILES=${JSON.stringify(['./', ...files.filter((f) => f !== 'index.html')])}
addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES.map(f=>new Request(f,{cache:'reload'}))))))
addEventListener('message',e=>{if(e.data==='apply')skipWaiting()})
addEventListener('activate',e=>e.waitUntil((async()=>{for(const k of await caches.keys())if(k.startsWith('chess-fish-app-')&&k!==CACHE)await caches.delete(k);await clients.claim()})()))
addEventListener('fetch',e=>{const u=new URL(e.request.url)
if(e.request.method!=='GET'||u.origin!==location.origin||u.pathname.includes('/maia/'))return
e.respondWith(caches.open(CACHE).then(async c=>(await c.match(e.request.mode==='navigate'?'./':e.request,{ignoreSearch:true,ignoreVary:true}))||fetch(e.request)))})
`)
writeFileSync('dist/.nojekyll', '')
console.log(`sw.js: ${files.length} files, ${(files.reduce((a, f) => a + statSync(`dist/${f}`).size, 0) / 1e6).toFixed(1)} MB`)
