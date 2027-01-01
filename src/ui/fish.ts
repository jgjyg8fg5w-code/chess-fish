// Every bot is the same fish with one thing wrong with it.
const BODY = 'M8 32C15 19 33 16 46 29L58 20C54 28 54 36 58 44L46 35C33 48 15 45 8 32Z'
const eye = '<circle class="cut" cx="20" cy="29" r="2.6"/>'
const body = (e = eye) => `<path d="${BODY}"/>${e}`
const line = (d: string, cls = 'ink') => `<path class="${cls}" d="${d}"/>`

const ART: Record<string, string> = {
  stockfish: body() + line('M28 25Q32 32 28 39', 'cutline'),
  maia: `<g transform="translate(0 -6)">${body()}</g>` + line('M25 38V54H19M35 37V54H29'),
  brilliant: body('<circle class="cut" cx="18" cy="29" r="2.4"/>') + line('M29 24V34M29 38.5V39M37 24V34M37 38.5V39', 'cutline'),
  tricky: body() + line('M4 4V20A5 5 0 0 0 13 20V17'),
  premove: `<g transform="translate(8 0) scale(.9) translate(0 3.5)">${body()}</g>` + line('M15 18C9 20 5 25 2 32C5 39 9 44 15 46'),
  worst: `<g transform="rotate(180 32 32)"><path d="${BODY}"/></g>` + line('M41 32L46 37M46 32L41 37', 'cutline'),
  draw: '<path d="M4 32C12 19 24 19 32 27C40 19 52 19 60 32C52 45 40 45 32 37C24 45 12 45 4 32Z"/><circle class="cut" cx="14" cy="30" r="2.5"/><circle class="cut" cx="50" cy="30" r="2.5"/>' + line('M27 30.5H37M27 34.5H37', 'cutline'),
  berserk: '<path d="M18 23L20 9L27 19L32 7L36 20L44 12L43 28Z"/>' + body('<circle class="cut" cx="20" cy="31" r="2.6"/>') + line('M14 25L24 28', 'cutline'),
  pacifist: body('') + line('M16 29Q20 33 24 29', 'cutline') + '<path d="M14 15C10 11 12 6 16 9C20 6 22 11 18 15L16 17Z"/>',
  greedy: '<path d="M20 32L5 15C18 7 36 14 46 29L58 20C54 28 54 36 58 44L46 35C36 50 18 57 5 49Z"/><circle class="cut" cx="23" cy="20" r="2.6"/><path d="M3 32C5 29 8 29 10 31L13 29V35L10 33C8 35 5 35 3 32Z"/>',
  mirror: `<g transform="translate(33 15) scale(.52)">${body()}</g><g transform="translate(31 15) scale(-.52 .52)">${body()}</g>` + line('M32 8V56'),
  drunk: `<g transform="rotate(-24 32 34)">${body('')}${line('M17 26L23 32M23 26L17 32', 'cutline')}</g><circle class="ink" cx="13" cy="22" r="3"/><circle class="ink" cx="20" cy="12" r="4"/><circle class="ink" cx="10" cy="8" r="2"/>`,
}
export const fish = (id: string) => `<svg class="fish" viewBox="0 0 64 64" aria-hidden="true">${ART[id]}</svg>`
const STAR = 'M12 3.2L14.7 8.9L20.9 9.7L16.3 14L17.5 20.2L12 17.1L6.5 20.2L7.7 14L3.1 9.7L9.3 8.9Z'
export const stars = (n: number) => `<span class="stars" role="img" aria-label="${n} of 3 stars">${[1, 2, 3].map((i) =>
  `<svg viewBox="0 0 24 24" aria-hidden="true"${i > n ? ' class="off"' : ''}><path d="${STAR}"/></svg>`).join('')}</span>`
export const person = '<svg class="fish" viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="21" r="11"/><path d="M11 55C12 41 21 36 32 36S52 41 53 55Z"/></svg>'

const ICON: Record<string, string> = {
  back: 'M15 5L8 12L15 19', fwd: 'M9 5L16 12L9 19', home: 'M19 12H5M11 6L5 12L11 18',
  undo: 'M8 5L4 9L8 13M4 9H14A5 5 0 0 1 14 19H9', pause: 'M9 6V18M15 6V18', play: 'M8 5.5L18 12L8 18.5Z',
  sound: 'M4 10V14H8L13 18V6L8 10ZM16.5 9A4.5 4.5 0 0 1 16.5 15M19 6.5A8 8 0 0 1 19 17.5', mute: 'M4 10V14H8L13 18V6L8 10ZM17 9.5L21 14.5M21 9.5L17 14.5',
  flip: 'M8 4V20M8 20L4.5 16.5M8 20L11.5 16.5M16 20V4M16 4L12.5 7.5M16 4L19.5 7.5',
  hint: 'M9.5 18H14.5M10.5 21H13.5M9.5 15C9.5 13.5 6.5 12.5 6.5 8.8A5.5 5.5 0 0 1 17.5 8.8C17.5 12.5 14.5 13.5 14.5 15Z',
  bar: 'M5 20V13M12 20V4M19 20V9', share: 'M12 15V4M8 8L12 4L16 8M5 13V20H19V13',
}
export const icon = (n: string) => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICON[n]}"/></svg>`
