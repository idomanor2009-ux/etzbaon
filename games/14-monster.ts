import { rankBy, type Ranking } from '../shared/cup.ts'
import { COLORS, drawChar, INK, mark, softDots, TAU } from './art.ts'
import { ringSpots, turnTo } from './base/arena.ts'
import { tapping } from './base/bots.ts'
import { heats, type HeatView } from './base/heats.ts'
import { H, W, type Ctx, type G, type Game, type Sim } from './types.ts'

const CX = W / 2, CY = H / 2
const ORBIT = 330
const SPEED = 1.15
const TIME = 34

type Man = { id: string; a: number; dir: 1 | -1; outAt: number; care: number }
/** A slice of the circle that the monster is about to slam. */
type Hit = { id: number; a: number; w: number; at: number; born: number; fired: boolean }
type View = { men: { id: string; a: number; dir: number; out: boolean }[]; hits: { id: number; pa: number; w: number; k: number; on: boolean }[] }

function bout(ctx: Ctx): Sim<View> {
  const spots = ringSpots(ctx.ids, 0, 0, 1, 1, ctx.rng)
  const men: Man[] = ctx.ids.map(id => ({ id, a: spots.get(id)!.a, dir: ctx.rng() < 0.5 ? 1 : -1, outAt: Infinity, care: 0.05 }))
  const tap = tapping()
  let hits: Hit[] = []
  let next = 1, clock = 0, attackAt = 1
  let rank: Ranking | null = null
  const of = (id: string) => men.find(m => m.id === id)!
  const speed = () => SPEED + clock * 0.025
  const inHit = (a: number, q: Hit, pad = 0) => Math.abs(turnTo(a, q.a)) < q.w / 2 + pad

  return {
    press(id, i) {
      const m = of(id)
      if (m.outAt < Infinity) return
      m.dir = m.dir === 1 ? -1 : 1
      // Turn back from where I was when I pressed.
      m.a += 2 * m.dir * speed() * i.lag
      ctx.emit('tap', 0, 0, id)
    },
    release() {},
    step(dt, t) {
      clock = t
      if (rank) return
      const alive = men.filter(m => m.outAt === Infinity)
      for (const m of alive) m.a += m.dir * speed() * dt
      if (t >= attackAt) {
        const warn = Math.max(0.62, 1.15 - t * 0.02)
        const n = 1 + Math.floor(ctx.rng() * Math.min(3.4, 1.3 + t / 9))
        const base = ctx.rng() < 0.6 && alive.length ? alive[Math.floor(ctx.rng() * alive.length)].a : ctx.rng() * TAU
        for (let i = 0; i < n; i++) hits.push({ id: next++, a: base + i / n * TAU + (ctx.rng() - 0.5) * 0.3, w: 0.75 + ctx.rng() * 0.35 + t * 0.012, born: t, at: t + warn, fired: false })
        attackAt = t + warn + Math.max(0.35, 0.75 - t * 0.015)
      }
      for (const q of hits) {
        if (t < q.at) continue
        if (!q.fired) { q.fired = true; ctx.emit('hit', CX + Math.cos(q.a) * ORBIT, CY + Math.sin(q.a) * ORBIT) }
        for (const m of alive) if (m.outAt === Infinity && t < q.at + 0.1 && inHit(m.a, q)) {
          m.outAt = t
          ctx.emit('out', CX + Math.cos(m.a) * ORBIT, CY + Math.sin(m.a) * ORBIT, m.id)
        }
      }
      hits = hits.filter(q => t < q.at + 0.28)
      if (men.filter(m => m.outAt === Infinity).length <= 1 || t > TIME) rank = rankBy(ctx.ids, id => [of(id).outAt])
    },
    view: () => ({
      men: men.map(m => ({ id: m.id, a: +m.a.toFixed(3), dir: m.dir, out: m.outAt < Infinity })),
      hits: hits.map(q => ({ id: q.id, pa: +q.a.toFixed(3), w: +q.w.toFixed(3), k: +Math.min(1, (clock - q.born) / (q.at - q.born)).toFixed(2), on: q.fired })),
    }),
    bot(id) {
      const m = of(id)
      if (m.outAt < Infinity) return tap(id, false)
      const risk = (dir: number) => hits.filter(q => !q.fired).some(q => inHit(m.a + dir * speed() * (q.at - clock), q, m.care))
      if (ctx.rng() < 0.04) m.care = -0.15 + ctx.rng() * 0.3
      return tap(id, risk(m.dir) && !risk(-m.dir) && ctx.rng() < 0.16)
    },
    rank: () => rank,
  }
}

export const monster: Game<HeatView<View>> = {
  id: 14, name: 'מפלצת במרכז', tint: '#4C5BD4',
  how: 'מקיפים את המפלצת, ולחיצה משנה כיוון. בורחים מהאזור האדום לפני שהיא מכה.',
  icon(g) { beast(g, 50, 52, 26, 0, false); drawChar(g, { char: 0, color: 1 }, 84, 26, 11) },
  start: ctx => heats(ctx, () => bout(ctx)),
  backdrop(g, box) {
    softDots(g, box, '#1E2A6B', '#26347F')
    g.fillStyle = '#33459E'; g.beginPath(); g.arc(CX, CY, 425, 0, TAU); g.fill()
    g.strokeStyle = '#FFB22E'; g.lineWidth = 7; g.lineCap = 'round'; g.setLineDash([24, 18]); g.stroke()
    g.strokeStyle = 'rgba(255,255,255,.25)'; g.lineWidth = 90; g.setLineDash([]); g.beginPath(); g.arc(CX, CY, ORBIT, 0, TAU); g.stroke()
  },
  draw(g, v, f) {
    let wild = false
    for (const q of v.hits) {
      wild ||= q.on
      g.beginPath(); g.moveTo(CX, CY); g.arc(CX, CY, 420, q.pa - q.w / 2, q.pa + q.w / 2); g.closePath()
      g.fillStyle = q.on ? '#FF4B5C' : 'rgba(255,75,92,.3)'; g.fill()
      if (q.on) continue
      // The red fills up from the middle. When it reaches the edge, the monster hits.
      g.beginPath(); g.moveTo(CX, CY); g.arc(CX, CY, 420 * q.k, q.pa - q.w / 2, q.pa + q.w / 2); g.closePath()
      g.fillStyle = 'rgba(255,75,92,.55)'; g.fill()
    }
    beast(g, CX, CY, 118, f.t, wild)
    for (const m of [...v.men].sort((a, b) => +(a.id === f.me) - +(b.id === f.me))) {
      if (m.out) continue
      const who = f.who.get(m.id)!, x = CX + Math.cos(m.a) * ORBIT, y = CY + Math.sin(m.a) * ORBIT
      const way = m.a + m.dir * Math.PI / 2
      if (who.me) {
        g.save(); g.translate(x + Math.cos(way) * 70, y + Math.sin(way) * 70); g.rotate(way)
        g.fillStyle = '#FFC928'; g.strokeStyle = INK; g.lineWidth = 8; g.lineJoin = 'round'
        g.beginPath(); g.moveTo(20, 0); g.lineTo(-12, -22); g.lineTo(-12, 22); g.closePath(); g.stroke(); g.fill(); g.restore()
      }
      drawChar(g, who, x, y, 40, { look: way, squash: who.me && f.since < 0.12 ? 0.25 : 0 })
      mark(g, who, x, y - 42, f.t)
    }
  },
}

/** A grumpy pincushion. */
function beast(g: G, x: number, y: number, r: number, t: number, wild: boolean) {
  g.save()
  g.translate(x, y); g.scale(1 + (wild ? 0.14 : Math.sin(t * 3) * 0.03), 1 + (wild ? 0.14 : 0))
  g.lineCap = 'round'
  for (let i = 0; i < 11; i++) {
    const a = i / 11 * TAU + 0.2, c = Math.cos(a), s = Math.sin(a)
    g.strokeStyle = '#DCE6FF'; g.lineWidth = r * 0.07; g.beginPath(); g.moveTo(c * r * 0.8, s * r * 0.8); g.lineTo(c * r * 1.35, s * r * 1.35); g.stroke()
    g.fillStyle = COLORS[i % 6].main; g.beginPath(); g.arc(c * r * 1.38, s * r * 1.38, r * 0.13, 0, TAU); g.fill()
  }
  g.fillStyle = '#E0384A'; g.strokeStyle = '#7A1020'; g.lineWidth = r * 0.09
  g.beginPath(); g.arc(0, 0, r, 0, TAU); g.fill(); g.stroke()
  g.lineWidth = r * 0.04
  for (const k of [0.35, 0.72]) { g.beginPath(); g.ellipse(0, 0, r * k, r * 0.97, 0, 0, TAU); g.stroke() }
  for (const s of [-1, 1]) {
    g.fillStyle = '#fff'; g.beginPath(); g.arc(s * r * 0.36, -r * 0.12, r * 0.24, 0, TAU); g.fill()
    g.fillStyle = INK; g.beginPath(); g.arc(s * r * 0.34, -r * 0.08, r * 0.12, 0, TAU); g.fill()
    g.strokeStyle = INK; g.lineWidth = r * 0.1; g.beginPath(); g.moveTo(s * r * 0.62, -r * 0.55); g.lineTo(s * r * 0.14, -r * 0.34); g.stroke()
  }
  g.fillStyle = INK; g.beginPath(); g.ellipse(0, r * 0.45, r * 0.36, wild ? r * 0.3 : r * 0.09, 0, 0, TAU); g.fill()
  g.restore()
}
