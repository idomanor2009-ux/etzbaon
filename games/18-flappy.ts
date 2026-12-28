import type { Ranking } from '../shared/cup.ts'
import { COLORS, drawChar, INK, mark, softDots, TAU } from './art.ts'
import { tapping } from './base/bots.ts'
import { heats, type HeatView } from './base/heats.ts'
import { lastOne, runners, slotX, type Runner } from './base/runner.ts'
import { H, W, type Ctx, type G, type Game, type Sim } from './types.ts'

const R = 36
const FALL = 1650
const FLAP = -610
const WIDE = 104
const TIME = 34

type Gate = { id: number; x: number; mid: number; gap: number }
type Man = Runner & { off: number; seen: number }
type View = { x: number; men: { id: string; y: number; up: boolean; slot: number; out: boolean }[]; gates: { id: number; gx: number; mid: number; gap: number }[]; hud: Record<string, number> }

function bout(ctx: Ctx): Sim<View> {
  const men: Man[] = runners(ctx.ids, H / 2 - 60, ctx.rng).map(m => ({ ...m, vy: FLAP * 0.6, off: 0, seen: -1 }))
  const gates: Gate[] = []
  const tap = tapping()
  let x = 0, next = 1, clock = 0
  let rank: Ranking | null = null
  const of = (id: string) => men.find(m => m.id === id)!
  const speed = () => 340 + clock * 9

  return {
    press(id) {
      const m = of(id)
      if (m.outAt < Infinity) return
      m.vy = FLAP
      ctx.emit('flap', 0, 0, id)
    },
    release() {},
    step(dt, t) {
      clock = t
      if (rank) return
      x += speed() * dt
      while (!gates.length || gates.at(-1)!.x < x + W + 300) {
        const last = gates.at(-1)
        const mid = Math.min(660, Math.max(240, (last?.mid ?? 450) + (ctx.rng() - 0.5) * 560))
        gates.push({ id: next++, x: Math.round(last ? last.x + 520 + ctx.rng() * 80 : 1450), mid: Math.round(mid), gap: Math.max(215, 340 - next * 9) })
      }
      while (gates[0].x < x - 300) gates.shift()
      for (const m of men) {
        if (m.outAt < Infinity) continue
        m.vy += FALL * dt
        m.y += m.vy * dt
        if (m.y < R) { m.y = R; m.vy = 0 }
        const at = x + slotX(m.slot)
        const hit = m.y > H - R || gates.some(q => Math.abs(q.x - at) < WIDE / 2 + R * 0.8 && Math.abs(m.y - q.mid) > q.gap / 2 - R * 0.8)
        if (hit) { m.outAt = t; ctx.emit('out', slotX(m.slot), m.y, m.id) }
      }
      rank = lastOne(men, t, TIME)
    },
    view: () => ({
      x: Math.round(x),
      men: men.map(m => ({ id: m.id, y: Math.round(m.y), up: m.vy < 0, slot: m.slot, out: m.outAt < Infinity })),
      gates: gates.map(q => ({ id: q.id, gx: q.x, mid: q.mid, gap: q.gap })),
      hud: Object.fromEntries(men.map(m => [m.id, Math.max(0, gates.filter(q => q.x > x + slotX(m.slot)).reduce((a, q) => Math.min(a, q.id), 999) - 1)])),
    }),
    bot(id) {
      const m = of(id), at = x + slotX(m.slot)
      const q = gates.find(q => q.x + WIDE / 2 + R > at)
      if (!q || m.outAt < Infinity) return tap(id, false)
      if (m.seen !== q.id) { m.seen = q.id; m.off = (ctx.rng() + ctx.rng() - 1) * 85 }
      return tap(id, m.y > q.mid + Math.min(55, q.gap / 2 - 62) + m.off && m.vy > -80)
    },
    rank: () => rank,
  }
}

export const flappy: Game<HeatView<View>> = {
  id: 18, name: 'מעופפים', tint: '#3BA7E0',
  how: 'כל לחיצה מנפנפת בכנפיים. עוברים בין הסלילים בלי לגעת, והאחרון באוויר מנצח.',
  icon(g) { wing(g, 48, 52, 24, true); drawChar(g, { char: 4, color: 1 }, 48, 50, 24, { look: 0 }) },
  start: ctx => heats(ctx, () => bout(ctx)),
  backdrop(g, b) {
    softDots(g, b, '#7CCBF2', '#8AD3F5')
    g.fillStyle = 'rgba(255,255,255,.75)'
    for (const [x, y, s] of [[120, 160, 1], [620, 90, 0.7], [1080, 230, 1.1], [1500, 120, 0.8], [360, 420, 0.6], [1320, 480, 0.7]]) {
      g.beginPath(); for (const [i, j, r] of [[-60, 8, 38], [0, -14, 54], [62, 6, 42]]) { g.moveTo(x + i * s + r * s, y + j * s); g.arc(x + i * s, y + j * s, r * s, 0, TAU) } g.fill()
    }
  },
  draw(g, v, f) {
    for (const q of v.gates) {
      const c = COLORS[q.id % 6], x = q.gx - v.x
      spool(g, x, -60, q.mid - q.gap / 2 + 60, c, false)
      spool(g, x, q.mid + q.gap / 2, H + 60 - q.mid - q.gap / 2, c, true)
    }
    for (const m of v.men) {
      if (m.out) continue
      const who = f.who.get(m.id)!, x = slotX(m.slot)
      wing(g, x, m.y, R, who.me ? f.since < 0.14 || m.up : m.up)
      drawChar(g, who, x, m.y, R, { look: m.up ? -0.6 : 0.6 })
      mark(g, who, x, m.y - R - 4, f.t)
    }
  },
}

function wing(g: G, x: number, y: number, r: number, up: boolean) {
  g.fillStyle = '#fff'; g.strokeStyle = INK; g.lineWidth = r * 0.12
  for (const s of [-1, 1]) {
    g.save(); g.translate(x + s * r * 0.85, y); g.scale(s, 1); g.rotate(up ? 0.5 : -0.5)
    g.beginPath(); g.ellipse(r * 0.45, 0, r * 0.6, r * 0.3, 0, 0, TAU); g.fill(); g.stroke(); g.restore()
  }
}

/** A tower of thread with a wooden rim at the opening. */
function spool(g: G, x: number, y: number, h: number, c: { main: string; dark: string; light: string }, top: boolean) {
  if (h <= 0) return
  g.lineJoin = 'round'
  g.fillStyle = c.main; g.strokeStyle = c.dark; g.lineWidth = 8
  g.fillRect(x - WIDE / 2 + 8, y, WIDE - 16, h); g.strokeRect(x - WIDE / 2 + 8, y, WIDE - 16, h)
  g.strokeStyle = c.light; g.lineWidth = 5; g.beginPath()
  for (let j = y + 24; j < y + h - 12; j += 26) { g.moveTo(x - WIDE / 2 + 16, j); g.lineTo(x + WIDE / 2 - 16, j + 8) }
  g.stroke()
  g.fillStyle = '#E9B463'; g.strokeStyle = '#7A4A14'; g.lineWidth = 8
  g.beginPath(); g.roundRect(x - WIDE / 2, top ? y : y + h - 36, WIDE, 36, 10); g.fill(); g.stroke()
}
