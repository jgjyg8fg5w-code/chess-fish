import type { Persona } from '../run'

const cap = (v: number) => Math.max(-1000, Math.min(1000, v))
/** How often it really premoved, how bad those blind moves were, and how good its second thoughts are. */
export const persona: Persona = async ({ choice, best, score }) => {
  const blind = choice.note === 'Premoved', loss = Math.max(0, cap(best) - cap(score))
  return blind ? { 'premoved%': 100, blindLoss: loss, 'blindBlunder%': loss >= 200 ? 100 : 0 } : { 'premoved%': 0, thoughtLoss: loss }
}
