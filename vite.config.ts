import { defineConfig } from 'vite'
export default defineConfig({ base: '/chess-fish/', build: { target: 'es2022' }, worker: { format: 'es' } })
