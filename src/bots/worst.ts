import { MATE } from '../engine'
import { all } from './common'
import type { Bot } from './types'

export const worst: Bot = {
  id: 'worst', name: 'Worstfish',
  blurb: 'Uses all its strength to find the worst move on the board.',
  async choose(ctx) {
    const { lines } = await all(ctx, 600)
    const l = lines.at(-1)!
    return { uci: l.uci, note: l.score < -MATE ? 'Getting mated, finally' : l.score > 300 ? 'Accidentally winning' : 'Going badly, as planned' }
  },
}
