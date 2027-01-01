// Drops the copy of ONNX Runtime that Vite adds; the app uses maia/ort.wasm.
import { readdirSync, rmSync } from 'node:fs'
readdirSync('ios/web/assets').filter((f) => f.startsWith('ort-wasm')).forEach((f) => rmSync(`ios/web/assets/${f}`))
