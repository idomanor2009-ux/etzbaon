import { rankBy, shuffle, type Ranking } from '../shared/cup.ts'
import { block, COLORS, drawChar, INK, mark, mat, pointer, TAU, timeLeft } from './art.ts'
import { bump, crosses, inside, offRect, turnTo, type Body, type Rect } from './base/arena.ts'
import { H, W, type Ctx, type G, type Game, type Sim } from './types.ts'

const R = 44
const SPIN = 2.1
const DRIVE = 250
const HOLD = 0.18         // shorter than this is a shot, longer is driving
const RELOAD = 0.5
const SHELL = 640
const TIME = 45
const FIELD: Rect = { x: 20, y: 20, w: W - 40, h: H - 40 }
const WALLS: Rect[] = [
  { x: 720, y: 330, w: 160, h: 240 }, { x: 330, y: 200, w: 220, h: 70 }, { x: 1050, y: 200, w: 220, h: 70 },
  { x: 330, y: 630, w: 220, h: 70 }, { x: 1050, y: 630, w: 220, h: 70 },
]

type Tank = Body & { id: string; a: number; held: number; shotAt: number; backAt: number; hits: number; lost: number; botDrive: number }
type Shell = Body & { id: number; p: string; age: number; bounced: boolean }
type View = {
  tanks: { id: string; x: number; y: number; a: number; dead: boolean; safe: boolean }[]
  shells: { id: number; x: number; y: number; p: string }[]
  left: number; hud: Record<string, number>
}

function start(ctx: Ctx): Sim<View> {
  // Corners, far from the walls. Two players start in opposite ones.
  const corners = [[130, 120], [W - 130, H - 120], [W - 130, 120], [130, H - 120]]
  const order = shuffle(ctx.ids, ctx.rng)
  const tanks: Tank[] = ctx.ids.map(id => ({ id, x: corners[order.indexOf(id)][0], y: corners[order.indexOf(id)][1], a: ctx.rng() * TAU, vx: 0, vy: 0, r: R, mass: 1, held: -1, shotAt: -9, backAt: 0, hits: 0, lost: 0, botDrive: 0 }))
  let shells: Shell[] = []
  let next = 1, clock = 0, left = TIME
  let rank: Ranking | null = null
  const of = (id: string) => tanks.find(m => m.id === id)!
  const dead = (m: Tank) => clock < m.backAt - 1       // the last second before backAt is protection

  return {
    press(id, i) {
      const m = of(id)
      if (dead(m)) return
      m.a -= SPIN * i.lag
      m.held = 0
    },
    release(id) {
      const m = of(id)
      if (m.held >= 0 && m.held < HOLD && !dead(m) && clock - m.shotAt > RELOAD) {
        m.shotAt = clock
        const c = Math.cos(m.a), s = Math.sin(m.a)
        shells.push({ id: next++, p: id, x: m.x + c * R, y: m.y + s * R, vx: c * SHELL, vy: s * SHELL, r: 13, mass: 1, age: 0, bounced: false })
        ctx.emit('shoot', 0, 0, id)
      }
      m.held = -1
    },
    step(dt, t) {
      clock = t
      if (rank) return
      left = Math.max(0, TIME - t)
      for (const m of tanks) {
        if (dead(m)) continue
        if (m.held < 0) { m.a += SPIN * dt; continue }
        m.held += dt
        if (m.held < HOLD) continue
        m.x += Math.cos(m.a) * DRIVE * dt
        m.y += Math.sin(m.a) * DRIVE * dt
        for (const w of WALLS) offRect(m, w, 0)
        inside(m, FIELD, 0)
      }
      const here = tanks.filter(m => !dead(m))
      here.forEach((a, i) => here.slice(i + 1).forEach(b => bump(a, b, 0)))
      for (const s of shells) {
        s.x += s.vx * dt; s.y += s.vy * dt; s.age += dt
        const wall = inside(s, FIELD, 1) || WALLS.some(w => offRect(s, w, 1))
        if (wall && s.bounced) s.age = 99
        if (wall) s.bounced = true
        const hit = here.find(m => m.id !== s.p && clock >= m.backAt && Math.hypot(m.x - s.x, m.y - s.y) < R + s.r)
        if (!hit || s.age > 9) continue
        s.age = 99
        of(s.p).hits++
        hit.lost++
        ctx.emit('out', hit.x, hit.y, hit.id)
        // Comes back far from everyone, with one safe second.
        const free = [[130, 120], [W - 130, 120], [130, H - 120], [W - 130, H - 120], [800, H - 110]]
        const gap = ([x, y]: number[]) => Math.min(...tanks.filter(o => o !== hit).map(o => Math.hypot(o.x - x, o.y - y)))
        ;[hit.x, hit.y] = free.reduce((a, b) => (gap(b) > gap(a) ? b : a))
        hit.backAt = clock + 2.4
        hit.held = -1
      }
      shells = shells.filter(s => s.age < 2.4)
      if (left === 0) rank = rankBy(ctx.ids, id => [of(id).hits, -of(id).lost])
    },
    view: () => ({
      tanks: tanks.map(m => ({ id: m.id, x: Math.round(m.x), y: Math.round(m.y), a: +m.a.toFixed(3), dead: dead(m), safe: clock < m.backAt })),
      shells: shells.map(s => ({ id: s.id, x: Math.round(s.x), y: Math.round(s.y), p: s.p })),
      left: Math.ceil(left), hud: Object.fromEntries(tanks.map(m => [m.id, m.hits])),
    }),
    bot(id) {
      const m = of(id)
      if (dead(m)) return false
      if (m.botDrive > clock) return true
      if (m.held >= 0) return false
      const seen = tanks.filter(o => o !== m && clock >= o.backAt && !WALLS.some(w => crosses(m.x, m.y, o.x, o.y, w, 10)))
      const aimed = seen.some(o => Math.abs(turnTo(Math.atan2(o.y - m.y, o.x - m.x), m.a)) < 0.09)
      if (aimed && clock - m.shotAt > RELOAD) return ctx.rng() < 0.7
      const open = !WALLS.some(w => crosses(m.x, m.y, m.x + Math.cos(m.a) * 260, m.y + Math.sin(m.a) * 260, w, R)) && Math.abs(m.x + Math.cos(m.a) * 260 - W / 2) < 740 && Math.abs(m.y + Math.sin(m.a) * 260 - H / 2) < 400
      // Nobody in sight: go looking, mostly toward the nearest rival.
      const near = tanks.filter(o => o !== m).reduce((p, q) => (Math.hypot(q.x - m.x, q.y - m.y) < Math.hypot(p.x - m.x, p.y - m.y) ? q : p))
      const toward = Math.abs(turnTo(Math.atan2(near.y - m.y, near.x - m.x), m.a)) < 0.9
      if (open && ctx.rng() < (seen.length ? 0.004 : toward ? 0.3 : 0.015)) m.botDrive = clock + 0.6 + ctx.rng()
      return m.botDrive > clock
    },
    rank: () => rank,
  }
}

export const tanks: Game<View> = {
  id: 3, name: 'טנקים', tint: '#7B6A2B',
  how: 'הצריח מסתובב. לחיצה קצרה יורה, והחזקה מסיעה לכיוון החץ. כל פגיעה היא נקודה.',
  icon(g) { tank(g, { char: 1, color: 2 }, 44, 54, -0.6, 24) },
  start,
  backdrop(g, box) {
    mat(g, box, '#6B5B22', '#A8924A')
    for (const w of WALLS) block(g, w.x, w.y, w.w, w.h, '#E9B463', '#7A4A14')
  },
  draw(g, v, f) {
    for (const s of v.shells) {
      const c = COLORS[f.who.get(s.p)!.color]
      g.fillStyle = c.main; g.strokeStyle = c.dark; g.lineWidth = 6
      g.beginPath(); g.arc(s.x, s.y, 14, 0, TAU); g.fill(); g.stroke()
    }
    for (const m of v.tanks) {
      if (m.dead) continue
      const who = f.who.get(m.id)!
      // My turret locks at once, before the server answers.
      const a = who.me && f.down && f.since < 0.3 ? (f.pressed?.tanks?.find((p: { id: string }) => p.id === m.id)?.a ?? m.a) : m.a
      if (who.me) pointer(g, m.x, m.y, a, 92, 150, '#FFC928')
      g.globalAlpha = m.safe && Math.sin(f.t * 25) > 0 ? 0.4 : 1
      tank(g, who, m.x, m.y, a, R)
      g.globalAlpha = 1
      mark(g, who, m.x, m.y - R - 18, f.t)
    }
    timeLeft(g, v.left)
  },
}

function tank(g: G, who: { char: number; color: number }, x: number, y: number, a: number, r: number) {
  const c = COLORS[who.color]
  g.save()
  g.translate(x, y); g.rotate(a)
  g.lineJoin = 'round'
  g.fillStyle = INK
  for (const s of [-1, 1]) { g.beginPath(); g.roundRect(-r * 1.05, s * r * 0.85 - r * 0.24, r * 2.1, r * 0.48, r * 0.2); g.fill() }
  g.fillStyle = c.light; g.strokeStyle = c.dark; g.lineWidth = r * 0.12
  g.beginPath(); g.roundRect(-r * 0.95, -r * 0.72, r * 1.9, r * 1.44, r * 0.25); g.fill(); g.stroke()
  g.fillStyle = c.main
  g.beginPath(); g.roundRect(r * 0.3, -r * 0.2, r * 1.45, r * 0.4, r * 0.12); g.fill(); g.stroke()
  g.restore()
  drawChar(g, who, x, y, r * 0.66, { look: a, mood: 'fierce' })
}
