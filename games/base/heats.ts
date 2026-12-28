import { rankBy, type Ranking } from '../../shared/cup.ts'
import type { Ctx, Sim } from '../types.ts'

/** A game made of short bouts. A quick knockout starts another bout instead of ending the round after 4 seconds. */
export type HeatView<V> = V & { cut: number; heat: number; pts: Record<string, number>; won: string[] | null }

const PAUSE = 1.8
const READY = 1
const MIN_TIME = 20

export function heats<V extends object>(ctx: Ctx, make: () => Sim<V>): Sim<HeatView<V>> {
  let bout = make()
  let heat = 1
  let from = 0        // when the current bout began
  let endedAt = -1
  let done: Ranking | null = null
  const pts: Record<string, number> = Object.fromEntries(ctx.ids.map(id => [id, 0]))
  const live = (t: number) => endedAt < 0 && t >= from
  let clock = 0

  return {
    press(id, i) { if (live(clock)) bout.press(id, i) },
    release(id, i) { if (live(clock)) bout.release(id, i) },
    step(dt, t, now) {
      clock = t
      // A finished bout keeps running so that falls and slides can end nicely. Its ranking no longer changes.
      if (t >= from) bout.step(dt, t - from, now)
      if (done) return
      if (live(t)) {
        const rank = bout.rank()
        if (!rank) return
        endedAt = t
        // One point for every player you beat in this bout.
        let below = ctx.ids.length
        for (const group of rank) {
          below -= group.length
          for (const id of group) pts[id] += below
        }
        if (t >= MIN_TIME) {
          const last = new Map(rank.flatMap((g, i) => g.map(id => [id, -i] as const)))
          done = rankBy(ctx.ids, id => [pts[id], last.get(id)!])
        }
      } else if (endedAt >= 0 && t >= endedAt + PAUSE) {
        bout = make()
        heat++
        endedAt = -1
        from = t + READY
      }
    },
    view: id => ({ ...bout.view(id), cut: heat, heat, pts, won: endedAt < 0 ? null : bout.rank()![0] }),
    bot: id => live(clock) && bout.bot(id),
    rank: () => done,
  }
}
