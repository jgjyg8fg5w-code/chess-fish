// Runs inside the app in the iPhone simulator: Maia against Brilliant Fish, for real.
const wait = async (what, f, s) => {
  for (let i = 0; i < s * 5; i++) {
    if (document.querySelector('[role=alert]')) throw new Error(document.documentElement.dataset.fault)
    const v = f(); if (v) return v; await new Promise((r) => setTimeout(r, 200)) }
  throw new Error('Timed out: ' + what + ' | ' + document.body.innerText.slice(0, 400))
}
const click = (s) => { const e = document.querySelector(s); if (!e) throw new Error('Missing ' + s); e.click() }
await wait('start screen', () => document.querySelector('[data-mode=watch]'), 20)
// Stockfish on its own first, so a failure points at one engine.
click('[data-bot=greedy]'); click('[data-colour=b]'); click('[data-go]')
await wait('a Stockfish move', () => document.querySelector('.moves button'), 40)
click('[data-act=home]')
click('[data-mode=watch]'); click('[data-slot=w]'); click('[data-bot=maia]'); click('[data-slot=b]'); click('[data-bot=brilliant]'); click('[data-go]')
await wait('Maia to load', () => document.querySelector('.table'), 90)
await wait('moves', () => document.querySelectorAll('.moves button').length >= 5, 90)
return 'PASS ' + [...document.querySelectorAll('.moves button')].map((b) => b.textContent).join(' ')
