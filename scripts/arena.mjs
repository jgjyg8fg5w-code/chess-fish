// Plays and measures bots from the command line. See arena/run.ts for the commands.
import { createServer } from 'vite'
const s = await createServer({ configFile: false, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, watch: null, hmr: false, ws: false } })
await (await s.ssrLoadModule('/arena/run.ts')).main()
await s.close()
process.exit(0)
