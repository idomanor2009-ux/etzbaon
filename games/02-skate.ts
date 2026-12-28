import type { Ranking } from '../shared/cup.ts'
import { block, COLORS, drawChar, INK, mark, softDots, TAU } from './art.ts'
import { tapping } from './base/bots.ts'
import { finishLine, focus, places, progress, raceRank, type Racer } from './base/race.ts'
import { W, type Ctx, type G, type Game, type Sim } from './types.ts'

const LENGTH = 17_000
const LIMIT = 48
const KICK = 190
const TOP = 1800
const FASTEST = 0.07      // no finger taps faster than this

type Skater = Racer & { v: number; tapAt: number; rate: number }
type View = { men: { id: string; x: number; v: number }[]; hud: Record<string, number> }

function start(ctx: Ctx): Sim<View> {
  const men: Skater[] = ctx.ids.map(id => ({ id, x: 0, v: 0, doneAt: Infinity, tapAt: -1, rate: 0.13 + ctx.rng() * 0.06 }))
  const tap = tapping()
  let clock = 0
  let rank: Ranking | null = null
  const of = (id: string) => men.find(m => m.id === id)!
  return {
    press(id) {
      const m = of(id)
      if (clock - m.tapAt < FASTEST) return
      m.tapAt = clock
      m.v += KICK * (1 - m.v / TOP)
    },
    release() {},
    step(dt, t) {
      clock = t
      if (rank) return
      for (const m of men) {
        m.v *= Math.exp(-1.1 * dt)
        m.x += m.v * dt
        if (m.x >= LENGTH && m.doneAt === Infinity) { m.doneAt = t; ctx.emit('point', 0, 0, m.id) }
      }
      rank = raceRank(men, t, LIMIT)
    },
    view: () => ({ men: men.map(m => ({ id: m.id, x: Math.round(m.x), v: Math.round(m.v) })), hud: places(men) }),
    bot: id => tap(id, clock - of(id).tapAt > of(id).rate && ctx.rng() < 0.75),
    rank: () => rank,
  }
}

const TOP_Y = 200
const LANE = 165

export const skate: Game<View> = {
  id: 2, name: 'סקייטבורד', tint: '#E0483E',
  how: 'לוחצים הכי מהר שאפשר עד קו הסיום.',
  icon(g) { board(g, 50, 74, 30, 3); drawChar(g, { char: 0, color: 3 }, 50, 44, 26, { look: 0 }) },
  start,
  backdrop(g, box) { softDots(g, box, '#234A8F', '#2A58A8') },
  draw(g, v, f) {
    const cam = focus(v.men, f.me).x - 500
    // Buttons, spools and stitches fly by, so speed can be seen.
    for (let k = Math.floor((cam * 0.5 - 100) / 420); k * 420 - cam * 0.5 < W + 300; k++) {
      const x = k * 420 - cam * 0.5
      g.fillStyle = COLORS[((k % 6) + 6) % 6].main; g.globalAlpha = 0.45
      g.beginPath(); g.arc(x, 130, 46, 0, TAU); g.fill()
      g.fillStyle = '#234A8F'
      for (const [i, j] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { g.beginPath(); g.arc(x + i * 14, 130 + j * 14, 7, 0, TAU); g.fill() }
      g.globalAlpha = 1
    }
    const lanes = v.men.length
    const y0 = TOP_Y + (4 - lanes) * LANE / 2
    v.men.forEach((m, i) => {
      const y = y0 + i * LANE
      const c = COLORS[f.who.get(m.id)!.color]
      block(g, -400, y, W + 800, LANE - 14, m.id === f.me ? '#5B7FD6' : '#3B5FB5', INK, 0)
      g.strokeStyle = c.light; g.lineWidth = 6; g.setLineDash([50, 60]); g.lineDashOffset = cam % 110
      g.beginPath(); g.moveTo(-400, y + LANE - 30); g.lineTo(W + 400, y + LANE - 30); g.stroke(); g.setLineDash([]); g.lineDashOffset = 0
    })
    if (LENGTH - cam < W + 400) finishLine(g, LENGTH - cam, y0, y0 + lanes * LANE - 14)
    v.men.forEach((m, i) => {
      const who = f.who.get(m.id)!, x = m.x - cam, y = y0 + i * LANE + 72
      if (x < -300 || x > W + 300) return
      if (m.v > 700) {
        g.strokeStyle = 'rgba(255,255,255,.6)'; g.lineWidth = 6
        for (const d of [-20, 5, 30]) { g.beginPath(); g.moveTo(x - 75, y + d); g.lineTo(x - 75 - m.v / 11, y + d); g.stroke() }
      }
      board(g, x, y + 48, 52, f.t * m.v / 60)
      drawChar(g, who, x, y - 2, 42, { look: 0, squash: who.me && f.since < 0.1 ? 0.25 : 0, mood: m.v > 900 ? 'wow' : 'happy' })
      mark(g, who, x, y - 46, f.t)
    })
    progress(g, v.men, f, LENGTH)
  },
}

function board(g: G, x: number, y: number, r: number, spin: number) {
  g.strokeStyle = '#7A4A14'; g.lineWidth = r * 0.3; g.lineCap = 'round'; g.lineJoin = 'round'
  g.beginPath(); g.moveTo(x - r * 1.2, y - r * 0.2); g.lineTo(x - r * 0.8, y); g.lineTo(x + r * 0.8, y); g.lineTo(x + r * 1.2, y - r * 0.2); g.stroke()
  for (const s of [-0.6, 0.6]) {
    g.fillStyle = '#FFC928'; g.beginPath(); g.arc(x + r * s, y + r * 0.3, r * 0.2, 0, TAU); g.fill()
    g.fillStyle = INK; g.beginPath(); g.arc(x + r * s + Math.cos(spin) * r * 0.1, y + r * 0.3 + Math.sin(spin) * r * 0.1, r * 0.06, 0, TAU); g.fill()
  }
}
