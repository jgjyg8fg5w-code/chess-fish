// Renders the app icons (PNG and a Windows .ico) from the fish.
import { chromium } from 'playwright-core'
import { writeFileSync } from 'node:fs'
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="#ff5a36"/>
<g transform="translate(18 18)"><path fill="#1d0a04" d="M8 32C15 19 33 16 46 29L58 20C54 28 54 36 58 44L46 35C33 48 15 45 8 32Z"/><path fill="#1d0a04" d="M24 21V11H28V14H31V11H35V14H38V11H42V25Z"/><circle cx="20" cy="30" r="2.8" fill="#ff5a36"/></g></svg>`
const b = await chromium.launch(), p = await b.newPage()
const shot = async (s) => {
  await p.setViewportSize({ width: s, height: s })
  await p.setContent(`<style>*{margin:0}svg{display:block;width:${s}px}</style>${svg}`)
  return p.screenshot()
}
writeFileSync('public/icon-192.png', await shot(192))
writeFileSync('public/icon-512.png', await shot(512))
writeFileSync('public/apple-touch-icon.png', await shot(180))
writeFileSync('ios/App/Assets.xcassets/AppIcon.appiconset/icon.png', await shot(1024))
const ico = await shot(256), head = Buffer.alloc(22)
head.writeUInt16LE(1, 2); head.writeUInt16LE(1, 4); head.writeUInt16LE(1, 10); head.writeUInt16LE(32, 12)
head.writeUInt32LE(ico.length, 14); head.writeUInt32LE(22, 18)
writeFileSync('public/chess-fish.ico', Buffer.concat([head, ico]))
await b.close()
