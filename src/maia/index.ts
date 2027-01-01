import { NATIVE } from '../native'
import { decode, encode } from './encode'

type Pending = { ok: (v: never) => void; fail: (e: Error) => void }

/** Maia-3 in its own worker. Nothing is fetched until `load(true)`. */
export class Maia {
  ready = false
  onProgress: (v: number) => void = () => {}
  private worker: Worker | null = null
  private pending = new Map<number, Pending>()
  private next = 0

  private call<T>(msg: object, transfer: Transferable[] = []): Promise<T> {
    if (!this.worker) {
      this.worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
      this.worker.onmessage = ({ data }) => {
        if (data.type === 'progress') return this.onProgress(data.value)
        const p = this.pending.get(data.id)
        this.pending.delete(data.id)
        if (data.error) p?.fail(new Error(data.error))
        else p?.ok(data.result as never)
      }
      this.worker.onerror = (e) => this.reset(new Error(e.message || 'Maia could not start'))
    }
    const id = this.next++
    return new Promise<T>((ok, fail) => {
      this.pending.set(id, { ok, fail } as Pending)
      this.worker!.postMessage({ ...msg, id }, transfer)
    })
  }

  private reset(e: Error) {
    this.worker?.terminate()
    this.worker = null
    this.ready = false
    this.pending.forEach((p) => p.fail(e))
    this.pending.clear()
  }

  /** Resolves false when the model isn't on this device and `download` is off. */
  async load(download: boolean): Promise<boolean> {
    if (this.ready) return true
    const base = new URL(import.meta.env.BASE_URL, location.href).href
    for (let attempt = 0; ; attempt++) {
      try {
        if (NATIVE) return (this.ready = await this.startBundled(base))
        return (this.ready = await this.call<boolean>({ type: 'load', base, download }))
      } catch (e) {
        // The runtime can't restart in the same worker, and memory from a closed page may linger.
        this.reset(e as Error)
        if (attempt >= 2 || !/memory|initWasm|Aborted|allocate/i.test((e as Error).message)) throw e
        await new Promise((r) => setTimeout(r, 1000 * 3 ** attempt))
      }
    }
  }

  /** In the iPhone app the files ship with it, and only the page itself can read them reliably. */
  private async startBundled(base: string): Promise<boolean> {
    const read = async (f: string) => {
      const res = await fetch(`${base}maia/${f}`)
      if (!res.ok) throw new Error(`Missing ${f}`)
      return res.arrayBuffer()
    }
    const [model, runtime] = await Promise.all([read('maia3.onnx'), read('ort.wasm')])
    return this.call<boolean>({ type: 'start', model, runtime }, [model, runtime])
  }

  async policy(fen: string, rating: number): Promise<[string, number][]> {
    await this.load(false)
    return decode(fen, await this.call<Float32Array>({ type: 'run', tokens: encode(fen), rating }))
  }
}
