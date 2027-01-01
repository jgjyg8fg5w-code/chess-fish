// Sound, haptics, sharing and screen wake, through the iPhone app when inside it.
type Bridge = { postMessage(m: object): void }
const bridge = (window as { webkit?: { messageHandlers?: { fish?: Bridge } } }).webkit?.messageHandlers?.fish
export const NATIVE = !!bridge

export type Knock = 'move' | 'capture' | 'check' | 'end' | 'win' | 'catch'
let audio: AudioContext | null = null
// Browsers only allow sound after a tap.
addEventListener('pointerdown', () => {
  if (!('AudioContext' in window)) return
  audio ??= new AudioContext()
  if (audio.state !== 'running') void audio.resume()
})

/** A short wooden knock: a pitched thud that dies away quickly. */
function thud(at: number, hz: number, loud: number, length = 0.07) {
  const o = audio!.createOscillator(), g = audio!.createGain()
  o.type = 'triangle'
  o.frequency.setValueAtTime(hz * 1.8, at)
  o.frequency.exponentialRampToValueAtTime(hz, at + 0.02)
  g.gain.setValueAtTime(loud, at)
  g.gain.exponentialRampToValueAtTime(0.0001, at + length)
  o.connect(g).connect(audio!.destination)
  o.start(at)
  o.stop(at + length)
}

export function knock(k: Knock) {
  bridge?.postMessage({ haptic: k === 'win' || k === 'catch' ? 'end' : k })
  if (audio?.state !== 'running') return
  const t = audio.currentTime
  if (k === 'move') thud(t, 210, 0.35)
  if (k === 'capture') { thud(t, 150, 0.5); thud(t + 0.045, 260, 0.3) }
  if (k === 'check') { thud(t, 210, 0.35); thud(t + 0.09, 420, 0.3, 0.14) }
  if (k === 'end') [262, 330, 392].forEach((hz, i) => thud(t + i * 0.13, hz, 0.3, 0.4))
  // A win climbs an octave, and a catch ends with two drops of water.
  if (k === 'win' || k === 'catch') [262, 330, 392, 523].forEach((hz, i) => thud(t + i * 0.11, hz, 0.3, 0.45))
  if (k === 'catch') [880, 1175].forEach((hz, i) => thud(t + 0.55 + i * 0.1, hz, 0.16, 0.18))
}

/** True when the iPhone app has taken over sharing. */
export function share(text: string): boolean {
  bridge?.postMessage({ share: text })
  return NATIVE
}

let want = false
let lock: WakeLockSentinel | null = null
export function keepAwake(on: boolean) {
  if (on === want && (!on || NATIVE || (lock && !lock.released))) return
  want = on
  if (bridge) return bridge.postMessage({ awake: on })
  if (!on) { void lock?.release(); lock = null }
  else navigator.wakeLock?.request('screen').then((l) => { if (want) lock = l; else void l.release() }, () => {})
}
