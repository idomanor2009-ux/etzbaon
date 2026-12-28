import { rankBy, shuffle, type Ranking } from '../../shared/cup.ts'

/** Shared by the games where the world slides by and the last one left wins. */
export type Runner = { id: string; y: number; vy: number; outAt: number; slot: number }

export const SCREEN_X = 330
export const SLOT = 84

export const runners = (ids: string[], y: number, rng: () => number): Runner[] => {
  const order = shuffle(ids, rng)
  return ids.map(id => ({ id, y, vy: 0, outAt: Infinity, slot: order.indexOf(id) }))
}
/** Each runner has a fixed place on the screen, so nobody hides behind another. */
export const slotX = (slot: number) => SCREEN_X + slot * SLOT

export function lastOne(all: Runner[], t: number, limit: number): Ranking | null {
  const alive = all.filter(r => r.outAt === Infinity).length
  if (alive > 1 && t < limit) return null
  // In a tie the front place is not better than the back one: obstacles reach it a moment earlier.
  return rankBy(all.map(r => r.id), id => { const r = all.find(q => q.id === id)!; return [r.outAt] })
}
