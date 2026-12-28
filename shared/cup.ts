// The rules of the cup. Pure functions, no clock and no network.

export const ROUND_OPTIONS = [3, 5, 7]
export const POINTS = [4, 2, 1, 0]

/** Best first. Players inside one group are tied. */
export type Ranking = string[][]

export function pointsFor(rank: Ranking): Record<string, number> {
  const out: Record<string, number> = {}
  let place = 0
  for (const group of rank) {
    for (const id of group) out[id] = POINTS[place] ?? 0
    place += group.length
  }
  return out
}

/** Sorts ids by score (high first); equal scores share a group. Scores are compared left to right. */
export function rankBy(ids: string[], score: (id: string) => number[]): Ranking {
  const cmp = (a: string, b: string) => {
    const x = score(a), y = score(b)
    const i = x.findIndex((v, k) => v !== y[k])
    return i < 0 ? 0 : y[i] - x[i]
  }
  const rank: Ranking = []
  for (const id of [...ids].sort(cmp)) {
    const last = rank.at(-1)
    if (last && cmp(last[0], id) === 0) last.push(id)
    else rank.push([id])
  }
  return rank
}

/** A new array in a fair random order. */
export function shuffle<T>(list: T[], rng: () => number): T[] {
  const out = [...list]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

/** Random games with no repeats. Only when there are fewer games than rounds do we start over. */
export function drawGames(all: number[], rounds: number, rng: () => number): number[] {
  const out: number[] = []
  while (out.length < rounds) {
    const bag = shuffle(all, rng)
    if (bag.length > 1 && bag[0] === out.at(-1)) bag.push(bag.shift()!)
    out.push(...bag)
  }
  return out.slice(0, rounds)
}

/** The host's list so far: known games, not more than the rounds, no repeats once there are enough games. */
export function validPicks(picks: number[], rounds: number, all: number[]): boolean {
  return picks.length <= rounds
    && picks.every(id => all.includes(id))
    && (all.length < rounds || new Set(picks).size === picks.length)
}
