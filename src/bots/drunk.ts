import { MATE, type Line } from '../engine'
import { all, sample, verify } from './common'
import type { Bot } from './types'

const rank = (uci: string, i: number, white: boolean) => (white ? 1 : -1) * Number(uci[i])

export const drunk: Bot = {
  id: 'drunk', name: 'Drunk Fish',
  blurb: 'Starts sharp and has a drink every few moves. Survive the opening.',
  async choose(ctx) {
    const { moves } = ctx.pos
    const drinks = Math.floor(moves.length / 8)
    const { lines } = await all(ctx, 500)
    const clear = drinks > 0 && ctx.rng() < 0.12
    if (!drinks || clear) {
      const [best] = await verify(ctx, lines.slice(0, 5), 500)
      return { uci: best.uci, note: clear ? 'A moment of clarity' : 'Stone-cold sober' }
    }
    const last = moves.at(-2) ?? '', white = moves.length % 2 === 0
    const again = (l: Line) => l.uci.slice(0, 2) === last.slice(2, 4)
    const back = (l: Line) => again(l) && l.uci.slice(2, 4) === last.slice(0, 2)
    // Calculates less with every glass, charges forward, and can't leave the last piece alone.
    const haste = Math.min(0.8, drinks * 0.12)
    const seems = (l: Line) => {
      const clip = (v: number) => Math.max(-1500, Math.min(1500, v))
      const score = clip(l.score) + (clip(l.glance) - clip(l.score)) * haste
      const ahead = rank(l.uci, 3, white) - rank(l.uci, 1, white)
      return score + drinks * (ahead * 6 + (back(l) ? 5 : again(l) ? 30 : 0))
    }
    const blur = 8 + drinks * drinks * 7
    const top = Math.max(...lines.map(seems))
    const pick = sample(lines, (l) => Math.exp((seems(l) - top) / blur), ctx.rng)
    const count = `${drinks} drink${drinks > 1 ? 's' : ''} in`
    const lost = lines[0].score - pick.score
    const note = back(pick) ? `${count}, going round in circles`
      : again(pick) ? `${count}, same piece again`
      : pick.score < -MATE && lines[0].score > -MATE ? `${count}, feeling invincible`
      : lost > 250 ? `${count}, what threat?` : count
    return { uci: pick.uci, note }
  },
}
