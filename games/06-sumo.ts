import { rankBy, type Ranking } from '../shared/cup.ts'
import { bump, glide, ringSpots, turnTo, type Body } from './base/arena.ts'
import { heats, type HeatView } from './base/heats.ts'
import { checks, denim, drawChar, hoop, meMark, tag, TAU } from './art.ts'
import { H, W, type Ctx, type Game, type Sim } from './types.ts'

const RING = 405
const R = 54
const SPIN = 2.5         // radians per second while choosing a direction
const CHARGE = 0.85      // seconds to full power
const POWER = 1450
const FRICTION = 2.9
const HEAVY = 2.2        // a crouching wrestler is hard to move
const CALM = 7           // seconds before the hoop starts to close
const CLOSE = 24         // seconds until it is fully closed, so a bout always ends

type Man = Body & { id: string; a: number; spin: 1 | -1; hold: number; outAt: number; z: number }
type View = { men: { id: string; x: number; y: number; a: number; z: number; charge: number; out: boolean }[]; r: number }

function bout(ctx: Ctx): Sim<View> {
  const spots = ringSpots(ctx.ids, W / 2, H / 2, 230, 230, ctx.rng)
  const men: Man[] = ctx.ids.map(id => ({ id, ...spots.get(id)!, vx: 0, vy: 0, r: R, mass: 1, spin: 1, hold: -1, outAt: Infinity, z: 1 }))
  let ring = RING
  let rank: Ranking | null = null
  const of = (id: string) => men.find(m => m.id === id)!

  return {
    press(id, i) {
      const m = of(id)
      if (m.outAt < Infinity) return
      // Aim where the arrow was on the player's own screen, not where it is by the time the press got here.
      m.a -= m.spin * SPIN * i.lag
      m.hold = 0
    },
    release(id) {
      const m = of(id)
      if (m.outAt < Infinity || m.hold < 0) return
      const power = POWER * (0.3 + 0.7 * Math.min(1, m.hold / CHARGE))
      m.vx += Math.cos(m.a) * power
      m.vy += Math.sin(m.a) * power
      m.hold = -1
      m.spin = m.spin === 1 ? -1 : 1
      ctx.emit('dash', m.x, m.y, id)
    },
    step(dt, t) {
      if (rank) {
        for (const m of men) { glide(m, dt, FRICTION * 2); if (m.outAt < Infinity) m.z = Math.max(0, m.z - dt * 2) }
        return
      }
      ring = RING * Math.min(1, Math.max(0, (CLOSE - t) / (CLOSE - CALM)))
      const alive = men.filter(m => m.outAt === Infinity)
      for (const m of men) {
        if (m.hold >= 0) m.hold += dt
        else m.a += m.spin * SPIN * dt
        m.mass = m.hold >= 0 ? HEAVY : 1
        glide(m, dt, FRICTION)
        if (m.outAt < Infinity) m.z = Math.max(0, m.z - dt * 2)
      }
      for (let i = 0; i < alive.length; i++) for (let j = i + 1; j < alive.length; j++) {
        const hit = bump(alive[i], alive[j], 0.95)
        if (hit > 120) ctx.emit('hit', (alive[i].x + alive[j].x) / 2, (alive[i].y + alive[j].y) / 2)
      }
      for (const m of alive) if (Math.hypot(m.x - W / 2, m.y - H / 2) > ring) {
        m.outAt = t
        m.hold = -1
        ctx.emit('out', m.x, m.y, m.id)
      }
      if (men.filter(m => m.outAt === Infinity).length <= 1) rank = rankBy(ctx.ids, id => [of(id).outAt])
    },
    view: () => ({
      men: men.map(m => ({
        id: m.id, x: Math.round(m.x), y: Math.round(m.y), a: +m.a.toFixed(3), z: +m.z.toFixed(2),
        charge: m.hold < 0 ? 0 : +Math.min(1, 0.05 + m.hold / CHARGE).toFixed(2), out: m.outAt < Infinity,
      })),
      r: Math.round(ring),
    }),
    bot(id) {
      const m = of(id)
      if (m.outAt < Infinity) return false
      const mid = Math.hypot(m.x - W / 2, m.y - H / 2)
      const rivals = men.filter(o => o !== m && o.outAt === Infinity)
      const near = rivals.reduce((a, b) => (Math.hypot(b.x - m.x, b.y - m.y) < Math.hypot(a.x - m.x, a.y - m.y) ? b : a), rivals[0])
      if (!near) return false
      const goal = mid > ring * 0.7 ? { x: W / 2, y: H / 2 } : near
      const dist = Math.hypot(goal.x - m.x, goal.y - m.y)
      if (m.hold >= 0) return m.hold < Math.min(0.7, dist / 650)
      return Math.abs(turnTo(Math.atan2(goal.y - m.y, goal.x - m.x), m.a)) < 0.16 && ctx.rng() < 0.6
    },
    rank: () => rank,
  }
}

export const sumo: Game<HeatView<View>> = {
  id: 6,
  name: 'סומו',
  how: 'לחיצה נועלת את החץ, החזקה צוברת כוח, ושחרור מסתער. דוחפים את כולם מחוץ לחישוק.',
  tint: '#1F9E93',
  icon(g) {
    hoop(g, 50, 52, 38, 7)
    drawChar(g, { char: 1, color: 3 }, 37, 54, 17, { look: 0 })
    drawChar(g, { char: 4, color: 0 }, 66, 54, 17, { look: Math.PI })
  },
  start: ctx => heats(ctx, () => bout(ctx)),
  backdrop(g, box) { denim(g, box) },
  draw(g, v, f) {
    const cx = W / 2, cy = H / 2
    g.fillStyle = 'rgba(10,20,60,.35)'
    g.beginPath(); g.arc(cx + 10, cy + 16, RING + 26, 0, TAU); g.fill()
    g.fillStyle = '#16296A'
    g.beginPath(); g.arc(cx, cy, RING + 20, 0, TAU); g.fill()
    checks(g, cx, cy, v.r)
    if (v.r > 4) hoop(g, cx, cy, v.r + 8, 22)

    const men = [...v.men].sort((a, b) => a.z - b.z).filter(m => m.z > 0).map(m => {
      const who = f.who.get(m.id)!
      const mine = who.me && f.down && !m.out
      // Until the server answers, my own arrow already locks and charges.
      const charge = m.charge || (mine ? Math.min(1, 0.05 + f.since / CHARGE) : 0)
      const a = mine && !m.charge ? (f.pressed?.men?.find((p: { id: string }) => p.id === m.id)?.a ?? m.a) : m.a
      return { ...m, who, charge, a }
    })
    // All arrows first, so they never cover a face or a name.
    g.lineJoin = 'round'; g.lineWidth = 12; g.strokeStyle = '#15235C'
    for (const m of men) if (!m.out) {
      g.save()
      g.translate(m.x, m.y); g.rotate(m.a)
      g.fillStyle = m.charge ? `hsl(${44 - m.charge * 40} 100% 55%)` : m.who.me ? '#FFC928' : '#fff'
      arrow(g, 128 + m.charge * 90)
      g.restore()
    }
    for (const m of men) {
      // Trembles when fully charged.
      const shake = m.charge >= 1 ? Math.sin(f.t * 70) * 4 : 0
      drawChar(g, m.who, m.x + shake, m.y, R * m.z, { look: m.a, squash: m.charge * 0.25, mood: m.out ? 'sad' : m.charge ? 'fierce' : 'happy' })
      if (m.out) continue
      if (m.who.me) meMark(g, m.x, m.y - 122, f.t) // above the arrow, so both stay visible
      else tag(g, m.who, m.x, m.y - R - 18)
    }
  },
}

/** Starts outside the body, so the body never hides it. */
function arrow(g: CanvasRenderingContext2D, len: number) {
  g.beginPath()
  g.moveTo(len, 0); g.lineTo(len - 38, -30); g.lineTo(len - 38, -12); g.lineTo(70, -12)
  g.lineTo(70, 12); g.lineTo(len - 38, 12); g.lineTo(len - 38, 30)
  g.closePath(); g.stroke(); g.fill()
}
