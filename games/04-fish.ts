import { rankBy, shuffle, type Ranking } from '../shared/cup.ts'
import { COLORS, drawChar, INK, mark, TAU, timeLeft } from './art.ts'
import { tapping } from './base/bots.ts'
import { heats, type HeatView } from './base/heats.ts'
import { H, W, type Ctx, type G, type Game, type Sim } from './types.ts'

const SURFACE = 235
const ROD = 215
const BOTTOM = 850
const DOWN = 640
const GOAL = 3
const TIME = 34

type Fish = { id: number; x: number; y: number; depth: number; vx: number; boot: boolean; until: number }
type Man = { id: string; x: number; y: number; dir: 0 | 1 | -1; got: Fish | null; fish: number; at: number }
type View = {
  men: { id: string; hx: number; y: number; got: 'fish' | 'boot' | null }[]
  fish: { id: number; x: number; y: number; vx: number; boot: boolean }[]
  left: number; hud: Record<string, string>
}

function bout(ctx: Ctx): Sim<View> {
  const order = shuffle(ctx.ids, ctx.rng)
  const men: Man[] = ctx.ids.map(id => ({ id, x: W * (order.indexOf(id) + 0.5) / ctx.ids.length, y: ROD, dir: 0, got: null, fish: 0, at: Infinity }))
  const tap = tapping()
  let fish: Fish[] = []
  let next = 1, spawnAt = 0, left = TIME, clock = 0
  let rank: Ranking | null = null
  const of = (id: string) => men.find(m => m.id === id)!
  /** They rise from the deep at any place. From the sides, the outer boats would catch everything first. */
  const spawn = (now: number, y = H + 60) => {
    const depth = Math.round(380 + ctx.rng() * 420)
    fish.push({ id: next++, x: 60 + ctx.rng() * (W - 120), y: Math.max(y, depth), depth, vx: (ctx.rng() < 0.5 ? 1 : -1) * (150 + ctx.rng() * 190), boot: ctx.rng() < 0.28, until: now + 7 + ctx.rng() * 5 })
  }
  for (let i = 0; i < 5; i++) spawn(0, 0)

  return {
    press(id, i) {
      const m = of(id)
      if (m.dir !== 0) return
      m.dir = 1
      m.y += DOWN * i.lag
      ctx.emit('dash', 0, 0, id)
    },
    release() {},
    step(dt, t) {
      clock = t
      if (rank) return
      left = Math.max(0, TIME - t)
      if (t >= spawnAt && fish.length < 5 + men.length) { spawn(t); spawnAt = t + 0.45 }
      for (const q of fish) {
        q.x += q.vx * dt
        if (q.x < 50) q.vx = Math.abs(q.vx)
        if (q.x > W - 50) q.vx = -Math.abs(q.vx)
        q.y = t > q.until ? q.y + 300 * dt : Math.max(q.depth, q.y - 300 * dt)
      }
      fish = fish.filter(q => q.y < H + 80)
      for (const m of men) {
        if (!m.dir) continue
        m.y += m.dir * dt * (m.dir > 0 ? DOWN : m.got?.boot ? 270 : m.got ? 420 : 560)
        if (m.y > BOTTOM) m.dir = -1
        if (!m.got) {
          const q = fish.find(q => Math.abs(q.x - m.x) < 50 && Math.abs(q.y - m.y) < 34)
          if (q) { m.got = q; m.dir = -1; fish = fish.filter(o => o !== q); ctx.emit(q.boot ? 'hit' : 'tap', m.x, m.y, m.id) }
        }
        if (m.y <= ROD) {
          m.y = ROD; m.dir = 0
          if (m.got && !m.got.boot) { m.fish++; m.at = t; ctx.emit('eat', m.x, ROD, m.id) }
          m.got = null
        }
      }
      if (left === 0 || men.some(m => m.fish >= GOAL)) rank = rankBy(ctx.ids, id => [of(id).fish, -of(id).at])
    },
    view: () => ({
      men: men.map(m => ({ id: m.id, hx: Math.round(m.x), y: Math.round(m.y), got: m.got ? (m.got.boot ? 'boot' as const : 'fish' as const) : null })),
      fish: fish.map(q => ({ id: q.id, x: Math.round(q.x), y: Math.round(q.y), vx: q.vx > 0 ? 1 : -1, boot: q.boot })),
      left: Math.ceil(left), hud: Object.fromEntries(men.map(m => [m.id, `${m.fish}/${GOAL}`])),
    }),
    bot(id) {
      const m = of(id)
      if (m.dir) return tap(id, false)
      const good = fish.some(q => !q.boot && Math.abs(q.x + q.vx * (q.y - ROD) / DOWN - m.x) < 38)
      return tap(id, good && clock > 0.6 && ctx.rng() < 0.22)
    },
    rank: () => rank,
  }
}

export const fishing: Game<HeatView<View>> = {
  id: 4, name: 'תפוס את הדג', tint: '#1B7FB8',
  how: 'לחיצה מורידה את החכה. תופסים דגים ולא נעליים, והראשון שמגיע ל-3 דגים מנצח.',
  icon(g) {
    g.strokeStyle = '#fff'; g.lineWidth = 3; g.beginPath(); g.moveTo(50, 4); g.lineTo(50, 42); g.stroke()
    fishy(g, 50, 60, 1, 27, 5)
  },
  start: ctx => heats(ctx, () => bout(ctx)),
  backdrop(g, b) {
    g.fillStyle = '#A9E1FF'; g.fillRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0)
    const bands = ['#36A6E0', '#2C93CC', '#2380B6', '#1B6DA0']
    bands.forEach((c, i) => {
      g.fillStyle = c
      const y = SURFACE + 20 + i * 165
      g.beginPath(); g.moveTo(b.x0, b.y1)
      for (let x = b.x0; x <= b.x1 + 80; x += 80) { g.lineTo(x, y); g.quadraticCurveTo(x + 40, y + 26, x + 80, y) }
      g.lineTo(b.x1 + 80, b.y1); g.fill()
    })
  },
  draw(g, v, f) {
    for (const q of v.fish) q.boot ? boot(g, q.x, q.y, 38) : fishy(g, q.x, q.y, q.vx, 40, q.id)
    for (const m of v.men) {
      const who = f.who.get(m.id)!, c = COLORS[who.color], x = m.hx
      g.strokeStyle = '#fff'; g.lineWidth = 5
      g.beginPath(); g.moveTo(x, 190); g.lineTo(x, m.y); g.stroke()
      if (m.got === 'fish') { g.save(); g.translate(x, m.y + 30); g.rotate(-Math.PI / 2); fishy(g, 0, 0, 1, 40, 1); g.restore() }
      else if (m.got) boot(g, x, m.y + 30, 38)
      else { g.strokeStyle = INK; g.lineWidth = 8; g.beginPath(); g.arc(x - 12, m.y + 6, 13, -0.2, Math.PI * 0.95); g.stroke() }
      const bob = Math.sin(f.t * 2 + x) * 5
      drawChar(g, who, x, 160 + bob, 46, { look: Math.PI / 2, mood: m.got === 'boot' ? 'sad' : m.got ? 'wow' : 'happy', squash: who.me && f.since < 0.15 ? 0.25 : 0 })
      g.fillStyle = c.main; g.strokeStyle = c.dark; g.lineWidth = 9; g.lineJoin = 'round'
      g.beginPath(); g.moveTo(x - 105, 192 + bob); g.lineTo(x + 105, 192 + bob); g.lineTo(x + 72, 254 + bob); g.lineTo(x - 72, 254 + bob); g.closePath(); g.fill(); g.stroke()
      mark(g, who, x, 112 + bob, f.t)
    }
    timeLeft(g, v.left)
  },
}

function fishy(g: G, x: number, y: number, dir: number, r: number, k: number) {
  const c = COLORS[k % 5 === 3 ? 1 : k % 5]
  g.save()
  g.translate(x, y); g.scale(dir, 1)
  g.fillStyle = c.main; g.strokeStyle = c.dark; g.lineWidth = r * 0.14; g.lineJoin = 'round'
  g.beginPath(); g.moveTo(-r * 0.7, 0); g.lineTo(-r * 1.45, -r * 0.6); g.lineTo(-r * 1.45, r * 0.6); g.closePath(); g.fill(); g.stroke()
  g.beginPath(); g.ellipse(0, 0, r, r * 0.68, 0, 0, TAU); g.fill(); g.stroke()
  g.setLineDash([r * 0.16, r * 0.14]); g.beginPath(); g.arc(r * 0.1, 0, r * 0.55, 1.9, 4.4); g.stroke(); g.setLineDash([])
  g.fillStyle = '#fff'; g.beginPath(); g.arc(r * 0.45, -r * 0.12, r * 0.22, 0, TAU); g.fill()
  g.fillStyle = INK; g.beginPath(); g.arc(r * 0.52, -r * 0.12, r * 0.11, 0, TAU); g.fill()
  g.restore()
}

function boot(g: G, x: number, y: number, r: number) {
  g.fillStyle = '#7A5A46'; g.strokeStyle = '#3E2A1E'; g.lineWidth = r * 0.16; g.lineJoin = 'round'
  g.beginPath()
  g.moveTo(x - r * 0.7, y - r); g.lineTo(x + r * 0.1, y - r); g.lineTo(x + r * 0.15, y); g.quadraticCurveTo(x + r, y, x + r, y + r * 0.7); g.lineTo(x - r * 0.7, y + r * 0.7)
  g.closePath(); g.fill(); g.stroke()
}
