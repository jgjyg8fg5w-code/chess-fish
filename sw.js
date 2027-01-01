const CACHE='chess-fish-app-665412355905'
const FILES=["./","apple-touch-icon.png","assets/index-By8InVpR.css","assets/index-Bz7sVO1A.js","assets/schibsted-grotesk-extra-wght-normal-zbKlBrz5.woff2","assets/schibsted-grotesk-latin-ext-wght-normal-nuXOCFmm.woff2","assets/schibsted-grotesk-latin-wght-normal-CoU9bHbl.woff2","assets/worker-DJndY-VU.js","chess-fish.ico","engine/stockfish-19-lite-single.js","engine/stockfish-19-lite-single.wasm","icon-192.png","icon-512.png","manifest.webmanifest"]
addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES.map(f=>new Request(f,{cache:'reload'}))))))
addEventListener('activate',e=>e.waitUntil((async()=>{for(const k of await caches.keys())if(k.startsWith('chess-fish-app-')&&k!==CACHE)await caches.delete(k);await clients.claim()})()))
addEventListener('fetch',e=>{const u=new URL(e.request.url)
if(e.request.method!=='GET'||u.origin!==location.origin||u.pathname.includes('/maia/'))return
e.respondWith(caches.open(CACHE).then(async c=>(await c.match(e.request.mode==='navigate'?'./':e.request,{ignoreSearch:true,ignoreVary:true}))||fetch(e.request)))})
