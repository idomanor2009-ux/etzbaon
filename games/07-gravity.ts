import type { Ranking } from '../shared/cup.ts'
import { block, drawChar, mark, softDots } from './art.ts'
import { tapping } from './base/bots.ts'
import { heats, type HeatView } from './base/heats.ts'
import { lastOne, runners, slotX, type Runner } from './base/runner.ts'
import { H, W, type Ctx, type Game, type Sim } from './types.ts'

const R = 38
const FLOOR = 760, CEIL = 170
const PULL = 7200
const TIME = 32

type Hole = { id: number; x: number; w: number; s: 1 | -1 }      // s: 1 = floor, -1 = ceiling
type Man = Runner & { g: 1 | -1; ground: number; lead: number; seen: number }
type View = { x: number; men: { id: string; y: number; g: number; slot: number; out: boolean }[]; holes: Hole[] }

function bout(ctx: Ctx): Sim<View> {
  const men: Man[] = runners(ctx.ids, FLOOR - R, ctx.rng).map(m => ({ ...m, g: 1, ground: 0, lead: 0, seen: -1 }))
  const holes: Hole[] = []
  const tap = tapping()
  let x = 0, clock = 0, next = 1
  let rank: Ranking | null = null
  const of = (id: string) => men.find(m => m.id === id)!
  const speed = () => 540 + clock * 22

  function dig() {
    const last = holes.at(-1)
    const s = !last ? 1 : ctx.rng() < 0.72 ? (last.s === 1 ? -1 : 1) : last.s
    // A hole on the other side leaves enough floor to land and to jump back.
    const gap = speed() * (last && s !== last.s ? 0.62 + ctx.rng() * 0.4 : 0.45 + ctx.rng() * 0.4)
    holes.push({ id: next++, s, x: Math.round(last ? last.x + last.w + gap : 1500), w: Math.round(speed() * (0.42 + ctx.rng() * 0.25)) })
  }
  const over = (m: Man) => holes.find(q => q.s === m.g && x + slotX(m.slot) > q.x + 8 && x + slotX(m.slot) < q.x + q.w - 8)

  return {
    press(id, i) {
      const m = of(id)
      // Pressed in time but arrived late: still counts.
      if (m.outAt < Infinity || clock - m.ground > i.lag + 0.09) return
      m.g = m.g === 1 ? -1 : 1
      m.vy = m.g * 350
      m.ground = -9
      ctx.emit('tap', 0, 0, id)
    },
    release() {},
    step(dt, t) {
      clock = t
      if (rank) return
      x += speed() * dt
      while (holes.length < 3 || holes.at(-1)!.x < x + W + 600) dig()
      while (holes[0].x + holes[0].w < x - 500) holes.shift()
      for (const m of men) {
        if (m.outAt < Infinity) continue
        m.vy += m.g * PULL * dt
        m.y += m.vy * dt
        const edge = m.g === 1 ? FLOOR - R : CEIL + R
        if ((m.y - edge) * m.g >= 0 && (m.y - edge) * m.g < 90 && !over(m)) { m.y = edge; m.vy = 0; m.ground = t }
        if (m.y < -60 || m.y > H + 60) { m.outAt = t; ctx.emit('out', slotX(m.slot), m.y < 0 ? 60 : H - 60, m.id) }
      }
      rank = lastOne(men, t, TIME)
    },
    view: () => ({
      x: Math.round(x), holes: holes.filter(q => q.x < x + W + 300),
      men: men.map(m => ({ id: m.id, y: Math.round(m.y), g: m.g, slot: m.slot, out: m.outAt < Infinity })),
    }),
    bot(id) {
      const m = of(id), at = x + slotX(m.slot)
      const q = holes.find(q => q.s === m.g && q.x + q.w > at)
      if (!q || m.outAt < Infinity) return tap(id, false)
      // A little careless: sometimes the lead is too short.
      if (m.seen !== q.id) { m.seen = q.id; m.lead = -0.05 + ctx.rng() * 0.36 }
      return tap(id, (q.x - at) / speed() < m.lead && clock - m.ground < 0.05)
    },
    rank: () => rank,
  }
}

export const gravity: Game<HeatView<View>> = {
  id: 7, name: 'היפוך כבידה', tint: '#5B3FB0',
  how: 'רצים לבד. לחיצה מעבירה מהרצפה לתקרה ובחזרה. לא ליפול לחורים.',
  icon(g) {
    block(g, 6, 82, 88, 14, '#FF7DC6', '#A62A72', 5); block(g, 6, 4, 88, 14, '#FF7DC6', '#A62A72', 5)
    drawChar(g, { char: 3, color: 2 }, 32, 62, 17, { look: 0 })
    g.save(); g.translate(68, 38); g.scale(1, -1); drawChar(g, { char: 0, color: 1 }, 0, 0, 17, { look: 0 }); g.restore()
  },
  start: ctx => heats(ctx, () => bout(ctx)),
  backdrop(g, box) { softDots(g, box, '#2B1C66', '#33227A') },
  draw(g, v, f) {
    for (const s of [1, -1]) {
      // The surface is whatever lies between the holes.
      let from = v.x - 400
      const y = s === 1 ? FLOOR : CEIL - 190
      for (const q of [...v.holes.filter(q => q.s === s), { x: v.x + W + 400, w: 0 }]) {
        if (q.x > from) block(g, from - v.x, y, q.x - from, 190, '#FF7DC6', '#A62A72', 14)
        from = Math.max(from, q.x + q.w)
      }
    }
    for (const m of v.men) {
      if (m.out) continue
      const who = f.who.get(m.id)!, px = slotX(m.slot)
      g.save()
      g.translate(px, m.y); g.scale(1, m.g)
      drawChar(g, who, 0, Math.abs(Math.sin(f.t * 14 + m.slot)) * -7, R, { look: 0 })
      g.restore()
      mark(g, who, px, m.y - R - 4, f.t)
    }
  },
}
