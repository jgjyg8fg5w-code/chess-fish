import * as ort from 'onnxruntime-web/wasm'

// ONNX Runtime reserves up to 4 GB of shared memory, which iPhones can refuse.
// Maia needs far less, so cap it (the fix used by CSSLab's own site).
const MAX_PAGES = 4096
const Native = WebAssembly.Memory
const Capped = function (d: WebAssembly.MemoryDescriptor) {
  return new Native(d?.shared && (d.maximum ?? 0) > MAX_PAGES ? { ...d, maximum: MAX_PAGES } : d)
}
Capped.prototype = Native.prototype
;(WebAssembly as { Memory: unknown }).Memory = Capped

const CACHE = 'chess-fish-maia-3'
const SIZE = 45_683_801 + 14_848_852
let session: ort.InferenceSession | null = null

async function load(base: string, mayDownload: boolean) {
  const cache = await caches.open(CACHE)
  const urls = [`${base}maia/maia3.onnx`, `${base}maia/ort.wasm`]
  let got = 0
  const files: ArrayBuffer[] = []
  for (const url of urls) {
    const hit = await cache.match(url, { ignoreVary: true })
    if (hit) {
      files.push(await hit.arrayBuffer())
      got += files.at(-1)!.byteLength
      continue
    }
    if (!mayDownload) return false
    const res = await fetch(url)
    if (!res.ok || !res.body) throw new Error(`Download failed (${res.status})`)
    const chunks: BlobPart[] = []
    const reader = res.body.getReader()
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      chunks.push(value as Uint8Array<ArrayBuffer>)
      got += value.length
      postMessage({ type: 'progress', value: Math.min(1, got / SIZE) })
    }
    const blob = new Blob(chunks)
    await cache.put(url, new Response(blob, { headers: { 'content-length': String(blob.size) } }))
    files.push(await blob.arrayBuffer())
  }
  return start(files[0], files[1])
}

async function start(model: ArrayBuffer, runtime: ArrayBuffer) {
  ort.env.wasm.numThreads = 1
  ort.env.wasm.wasmBinary = runtime
  session ??= await ort.InferenceSession.create(new Uint8Array(model), {
    executionProviders: ['wasm'],
    graphOptimizationLevel: 'basic',
  })
  return true
}

onmessage = async ({ data }) => {
  try {
    if (data.type === 'start') {
      postMessage({ id: data.id, result: await start(data.model, data.runtime) })
    } else if (data.type === 'load') {
      postMessage({ id: data.id, result: await load(data.base, data.download) })
    } else {
      const one = (v: number) => new ort.Tensor('float32', [v], [1])
      const out = await session!.run({
        tokens: new ort.Tensor('float32', data.tokens, [1, 64, 12]),
        elo_self: one(data.rating),
        elo_oppo: one(data.rating),
      })
      postMessage({ id: data.id, result: out.logits_move.data })
    }
  } catch (e) {
    postMessage({ id: data.id, error: e instanceof Error ? e.message : String(e) })
  }
}
