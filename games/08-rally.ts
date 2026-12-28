import { shuffle, type Ranking } from '../shared/cup.ts'
import { car, COLORS, INK, label, mark, softDots, TAU } from './art.ts'
import { bump, turnTo, type Body } from './base/arena.ts'
import { places, raceRank, type Racer } from './base/race.ts'
import { H, W, type Ctx, type G, type Game, type Sim } from './types.ts'

const CX = W / 2, CY = H / 2
const RX = 760, RY = 425      // outer edge
const HOLE = 0.5              // the island, as a part of the outer edge
const POWER = 2.6             // roundness of the corners
const LAPS = 3
const SPEED = 445
const TURN = 2.7
const LIMIT = 52
const SAND = [{ x: 800, y: 118, rx: 170, ry: 48 }, { x: 1385, y: 610, rx: 80, ry: 110 }, { x: 420, y: 745, rx: 150, ry: 60 }]

/** 1 on the outer edge, HOLE on the island. */
const ring = (x: number, y: number) => (Math.abs((x - CX) / RX) ** POWER + Math.abs((y - CY) / RY) ** POWER) ** (1 / POWER)
/** The driving direction (clockwise) at a spot. */
function along(x: number, y: number) {
  const nx = Math.sign(x - CX) * Math.abs((x - CX) / RX) ** (POWER - 1) / RX, ny = Math.sign(y - CY) * Math.abs((y - CY) / RY) ** (POWER - 1) / RY
  return Math.atan2(nx, -ny)
}
const spot = (a: number, k: number) => {
  const c = Math.cos(a), s = Math.sin(a), q = k / (Math.abs(c / RX) ** POWER + Math.abs(s / RY) ** POWER) ** (1 / POWER)
  return { x: CX + c * q, y: CY + s * q }
}

type Car = Omit<Racer, 'x'> & { body: Body; a: number; x: number; ang: number; down: boolean; line: number }
type View = { cars: { id: string; x: number; y: number; a: number; lap: number; sand: boolean }[]; hud: Record<string, string> }

function start(ctx: Ctx): Sim<View> {
  const order = shuffle(ctx.ids, ctx.rng)
  // Everyone starts on one line, side by side, just before the top straight.
  const A0 = -Math.PI * 0.62
  const cars: Car[] = ctx.ids.map(id => {
    const p = spot(A0, 0.6 + order.indexOf(id) * 0.1)
    return { id, body: { ...p, vx: 0, vy: 0, r: 34, mass: 1 }, a: 0, x: 0, ang: Math.atan2(p.y - CY, p.x - CX), doneAt: Infinity, down: false, line: 0.62 + ctx.rng() * 0.2 }
  })
  let rank: Ranking | null = null
  const of = (id: string) => cars.find(c => c.id === id)!
  const inSand = (b: Body) => SAND.some(s => ((b.x - s.x) / s.rx) ** 2 + ((b.y - s.y) / s.ry) ** 2 < 1)

  return {
    press(id) { of(id).down = true },
    release(id) { of(id).down = false },
    step(dt, t) {
      if (rank) return
      for (const c of cars) {
        const b = c.body, sand = inSand(b)
        const go = c.doneAt < Infinity ? 120 : SPEED * (sand ? 0.72 : 1)
        if (c.down) c.a += TURN * dt
        // The car slides: its movement follows its nose with a delay, and much more so in the sand.
        const k = 1 - Math.exp(-(sand ? 1.6 : 4.6) * dt)
        b.vx += (Math.cos(c.a) * go - b.vx) * k
        b.vy += (Math.sin(c.a) * go - b.vy) * k
        b.x += b.vx * dt; b.y += b.vy * dt
      }
      cars.forEach((a, i) => cars.slice(i + 1).forEach(b => bump(a.body, b.body, 0.4)))
      for (const c of cars) {
        const b = c.body, k = ring(b.x, b.y)
        const lo = HOLE + 0.075, hi = 0.94
        if (k < lo || k > hi) {
          const s = (k < lo ? lo : hi) / k
          b.x = CX + (b.x - CX) * s; b.y = CY + (b.y - CY) * s
          // The edge slows down and slowly straightens the car, so nobody gets stuck.
          const way = along(b.x, b.y), v = Math.max(0, b.vx * Math.cos(way) + b.vy * Math.sin(way))
          b.vx = Math.cos(way) * v * 0.97; b.vy = Math.sin(way) * v * 0.97
          c.a += turnTo(way, c.a) * Math.min(1, 5 * dt)
        }
        const ang = Math.atan2(b.y - CY, b.x - CX)
        c.x += turnTo(ang, c.ang)
        c.ang = ang
        if (c.x >= LAPS * TAU && c.doneAt === Infinity) { c.doneAt = t; ctx.emit('point', 0, 0, c.id) }
      }
      rank = raceRank(cars, t, LIMIT)
    },
    view: () => {
      const place = places(cars.map(c => ({ ...c, x: c.x * 100 })))
      return {
        cars: cars.map(c => ({ id: c.id, x: Math.round(c.body.x), y: Math.round(c.body.y), a: +c.a.toFixed(3), sand: inSand(c.body), lap: Math.min(LAPS, 1 + Math.floor(Math.max(0, c.x) / TAU)) })),
        hud: Object.fromEntries(cars.map(c => [c.id, `#${place[c.id]}`])),
      }
    },
    bot(id) {
      const c = of(id), b = c.body
      const ahead = { x: b.x + b.vx * 0.3, y: b.y + b.vy * 0.3 }
      const want = along(ahead.x, ahead.y) + (ring(ahead.x, ahead.y) - c.line) * 2.2
      return turnTo(want, c.a) > (c.down ? 0.02 : 0.1)
    },
    rank: () => rank,
  }
}

function path(g: G, k: number) {
  g.beginPath()
  for (let i = 0; i <= 120; i++) { const p = spot(i / 120 * TAU, k); g.lineTo(p.x, p.y) }
  g.closePath()
}

export const rally: Game<View> = {
  id: 8, name: 'ראלי', tint: '#C8742B',
  how: '3 הקפות. הרכב נוסע לבד, והחזקה פונה ימינה. בחול מחליקים.',
  icon(g) {
    g.strokeStyle = '#8A5A2B'; g.lineWidth = 26; g.beginPath(); g.ellipse(50, 54, 33, 26, 0, 0, TAU); g.stroke()
    car(g, { char: 1, color: 0 }, 52, 28, 0, 15)
  },
  start,
  backdrop(g, box) {
    softDots(g, box, '#D9A441', '#E3B45A')
    g.lineJoin = 'round'
    path(g, 1); g.fillStyle = '#8A5A2B'; g.fill(); g.strokeStyle = '#5E3A17'; g.lineWidth = 14; g.stroke()
    for (const s of SAND) { g.fillStyle = '#EBC77A'; g.beginPath(); g.ellipse(s.x, s.y, s.rx, s.ry, 0, 0, TAU); g.fill() }
    path(g, 0.76); g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 6; g.setLineDash([34, 30]); g.stroke(); g.setLineDash([])
    path(g, HOLE); g.fillStyle = '#3FA35B'; g.fill(); g.strokeStyle = '#1F6B38'; g.lineWidth = 14; g.stroke()
    for (const [x, y, i] of [[640, 345, 0], [800, 570, 1], [960, 345, 5]]) {
      g.fillStyle = COLORS[i].main; g.strokeStyle = COLORS[i].dark; g.lineWidth = 7
      g.beginPath(); g.arc(x, y, 42, 0, TAU); g.fill(); g.stroke()
      g.fillStyle = COLORS[i].dark
      for (const [p, q] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { g.beginPath(); g.arc(x + p * 12, y + q * 12, 6, 0, TAU); g.fill() }
    }
    const a = spot(-Math.PI * 0.62, HOLE), b = spot(-Math.PI * 0.62, 1)
    for (let i = 0; i < 10; i++) { g.strokeStyle = i % 2 ? '#fff' : INK; g.lineWidth = 22; g.beginPath(); g.moveTo(a.x + (b.x - a.x) * i / 10, a.y + (b.y - a.y) * i / 10); g.lineTo(a.x + (b.x - a.x) * (i + 1) / 10, a.y + (b.y - a.y) * (i + 1) / 10); g.stroke() }
  },
  draw(g, v, f) {
    for (const c of v.cars) if (c.sand) {
      g.fillStyle = 'rgba(255,240,200,.8)'
      for (let i = 0; i < 4; i++) { g.beginPath(); g.arc(c.x - Math.cos(c.a) * (40 + i * 16) + Math.sin(f.t * 30 + i * 2) * 9, c.y - Math.sin(c.a) * (40 + i * 16), 12 - i * 2, 0, TAU); g.fill() }
    }
    for (const c of v.cars) car(g, f.who.get(c.id)!, c.x, c.y, c.a, 36)
    for (const c of v.cars) mark(g, f.who.get(c.id)!, c.x, c.y - 36, f.t)
    const mine = v.cars.find(c => c.id === f.me) ?? v.cars[0]
    label(g, `הקפה ${mine.lap} מתוך ${LAPS}`, W / 2, CY + 5, 54, '#fff')
  },
}
