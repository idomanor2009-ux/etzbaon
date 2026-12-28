import { rankBy, shuffle, type Ranking } from '../shared/cup.ts'
import { block, COLORS, drawChar, INK, mark, mat, pointer, TAU, timeLeft } from './art.ts'
import { crosses, glide, inside, offRect, turnTo, type Body, type Rect } from './base/arena.ts'
import { tapping } from './base/bots.ts'
import { heats, type HeatView } from './base/heats.ts'
import { H, W, type Ctx, type Game, type Sim } from './types.ts'

const FIELD: Rect = { x: 30, y: 30, w: W - 60, h: H - 60 }
const R = 26
const CUP = 46
const SPIN = 1.9
const DRAG = 1.15
const MIN = 260, MAX = 1750
const METER = 1.15        // seconds for the power to go up and down again
const TIME = 30

/** via: good places to aim at when the hole is hidden. Only the bots use them. */
type Course = { tee: { x: number; y: number }; cup: { x: number; y: number }; walls: Rect[]; via: { x: number; y: number }[] }
const COURSES: Course[] = [
  { tee: { x: 210, y: 450 }, cup: { x: 1390, y: 450 }, walls: [{ x: 755, y: 240, w: 90, h: 420 }], via: [{ x: 800, y: 130 }, { x: 800, y: 770 }] },
  { tee: { x: 210, y: 700 }, cup: { x: 1390, y: 190 }, walls: [{ x: 520, y: 330, w: 80, h: 570 }, { x: 1000, y: 0, w: 80, h: 570 }], via: [{ x: 560, y: 190 }, { x: 800, y: 450 }, { x: 1040, y: 715 }] },
  { tee: { x: 210, y: 210 }, cup: { x: 800, y: 460 }, walls: [{ x: 560, y: 300, w: 70, h: 320 }, { x: 970, y: 300, w: 70, h: 320 }, { x: 560, y: 230, w: 480, h: 70 }], via: [{ x: 440, y: 740 }, { x: 800, y: 760 }] },
  { tee: { x: 210, y: 450 }, cup: { x: 1390, y: 700 }, walls: [{ x: 480, y: 180, w: 130, h: 130 }, { x: 480, y: 590, w: 130, h: 130 }, { x: 860, y: 385, w: 130, h: 130 }, { x: 1180, y: 520, w: 80, h: 380 }], via: [{ x: 1080, y: 290 }, { x: 1300, y: 420 }] },
]

type Ball = Body & { id: string; a: number; phase: 'aim' | 'power' | 'roll'; from: number; shots: number; inAt: number; want: number; slip: number; mouth: boolean }
type View = {
  balls: { id: string; x: number; y: number; a: number; power: number; phase: string; in: boolean }[]
  course: number; left: number; hud: Record<string, number>
}
const meter = (t: number) => 1 - Math.abs(1 - (t % METER) / METER * 2)
const speedOf = (k: number) => MIN + (MAX - MIN) * k

function bout(ctx: Ctx): Sim<View> {
  const course = Math.floor(ctx.rng() * COURSES.length), c = COURSES[course]
  const order = shuffle(ctx.ids, ctx.rng)
  const balls: Ball[] = ctx.ids.map(id => ({
    id, x: c.tee.x, y: c.tee.y + (order.indexOf(id) - (ctx.ids.length - 1) / 2) * 70, vx: 0, vy: 0, r: R, mass: 1,
    a: ctx.rng() * TAU, phase: 'aim', from: 0, shots: 0, inAt: Infinity, want: 0, slip: 0, mouth: false,
  }))
  const tap = tapping()
  let clock = 0, left = TIME
  let rank: Ranking | null = null
  const of = (id: string) => balls.find(b => b.id === id)!
  const dist = (b: Ball) => Math.hypot(b.x - c.cup.x, b.y - c.cup.y)

  return {
    press(id, i) {
      const b = of(id)
      if (b.inAt < Infinity || b.phase === 'roll') return
      if (b.phase === 'aim') { b.a -= SPIN * i.lag; b.phase = 'power'; b.from = clock - i.lag; ctx.emit('tap', 0, 0, id); return }
      const v = speedOf(meter(Math.max(0, clock - i.lag - b.from)))
      b.vx = Math.cos(b.a) * v; b.vy = Math.sin(b.a) * v
      b.phase = 'roll'
      b.shots++
      ctx.emit('hit', 0, 0, id)
    },
    release() {},
    step(dt, t) {
      clock = t
      if (rank) return
      left = Math.max(0, TIME - t)
      for (const b of balls) {
        if (b.inAt < Infinity) continue
        if (b.phase === 'aim') b.a += SPIN * dt
        if (b.phase !== 'roll') continue
        // Two half steps, so a fast ball cannot jump over a wall or the hole.
        for (let k = 0; k < 2; k++) {
          glide(b, dt / 2, DRAG)
          for (const w of c.walls) offRect(b, w, 0.8)
          inside(b, FIELD, 0.8)
          const v = Math.hypot(b.vx, b.vy)
          if (dist(b) < CUP - 6 && v < 950) {
            b.inAt = t; b.x = c.cup.x; b.y = c.cup.y
            ctx.emit('eat', b.x, b.y, b.id)
            break
          }
          if (v < 30) { b.vx = b.vy = 0; b.phase = 'aim'; b.slip = (ctx.rng() - 0.5) * 0.14; break }
        }
      }
      const waiting = balls.filter(b => b.inAt === Infinity).length
      if (waiting <= (balls.length > 2 ? 1 : 0) || left === 0 || (balls.length === 2 && waiting === 1)) {
        rank = rankBy(ctx.ids, id => [-of(id).inAt, of(id).inAt < Infinity ? 0 : -Math.round(dist(of(id)))])
      }
    },
    view: () => ({
      balls: balls.map(b => ({ id: b.id, x: Math.round(b.x), y: Math.round(b.y), a: +b.a.toFixed(3), phase: b.phase, power: b.phase === 'power' ? +meter(clock - b.from).toFixed(2) : 0, in: b.inAt < Infinity })),
      course, left: Math.ceil(left), hud: Object.fromEntries(balls.map(b => [b.id, b.shots])),
    }),
    bot(id) {
      const b = of(id)
      if (b.phase === 'roll' || b.inAt < Infinity) return tap(id, false)
      const seen = (p: { x: number; y: number }) => !c.walls.some(w => crosses(b.x, b.y, p.x, p.y, w, R + 4))
      const goal = [c.cup, ...[...c.via].reverse()].find(p => seen(p) && Math.hypot(p.x - b.x, p.y - b.y) > 60) ?? c.cup
      if (b.phase === 'aim') return tap(id, Math.abs(turnTo(Math.atan2(goal.y - b.y, goal.x - b.x) + b.slip, b.a)) < 0.035)
      const need = Math.hypot(goal.x - b.x, goal.y - b.y) * DRAG * (goal === c.cup ? 1.2 : 1)
      const now = speedOf(meter(clock - b.from))
      return tap(id, clock - b.from > 0.1 && Math.abs(now - Math.min(MAX - 60, Math.max(MIN + 60, need))) < 75)
    },
    rank: () => rank,
  }
}

export const golf: Game<HeatView<View>> = {
  id: 15, name: 'מיני גולף', tint: '#4B9E3A',
  how: 'לחיצה ראשונה קובעת כיוון, ולחיצה שנייה קובעת עוצמה. הראשון לגומה מנצח.',
  icon(g) {
    g.fillStyle = INK; g.beginPath(); g.ellipse(64, 78, 18, 7, 0, 0, TAU); g.fill()
    flag(g, 64, 78, 62); drawChar(g, { char: 0, color: 5 }, 28, 66, 17, { look: 0 })
  },
  start: ctx => heats(ctx, () => bout(ctx)),
  backdrop(g, box) { mat(g, box, '#2C7A3C', '#58B95C') },
  draw(g, v, f) {
    const c = COURSES[v.course]
    g.fillStyle = 'rgba(20,70,30,.35)'; g.beginPath(); g.arc(c.cup.x, c.cup.y, CUP + 14, 0, TAU); g.fill()
    g.fillStyle = '#123B1C'; g.beginPath(); g.arc(c.cup.x, c.cup.y, CUP, 0, TAU); g.fill()
    for (const w of c.walls) {
      const y = Math.max(w.y, 26), h = Math.min(w.y + w.h, H - 26) - y
      block(g, w.x, y, w.w, h, '#E9B463', '#7A4A14')
    }
    flag(g, c.cup.x, c.cup.y, 130)
    for (const b of [...v.balls].sort((a, b) => +(a.id === f.me) - +(b.id === f.me))) {
      if (b.in) continue
      const who = f.who.get(b.id)!
      if (b.phase !== 'roll') pointer(g, b.x, b.y, b.a, 42, who.me ? 150 : 95, who.me ? '#FFC928' : '#fff')
      drawChar(g, who, b.x, b.y, R + 3, { look: b.a })
      if (b.phase === 'power') {
        g.fillStyle = INK; g.beginPath(); g.roundRect(b.x - 72, b.y + 42, 144, 28, 14); g.fill()
        g.fillStyle = `hsl(${120 - b.power * 115} 85% 55%)`; g.beginPath(); g.roundRect(b.x - 66, b.y + 47, 132 * Math.max(0.12, b.power), 18, 9); g.fill()
      }
      mark(g, who, b.x, b.y - R - 6, f.t)
    }
    timeLeft(g, v.left)
  },
}

function flag(g: CanvasRenderingContext2D, x: number, y: number, h: number) {
  g.strokeStyle = '#fff'; g.lineWidth = h * 0.07; g.lineCap = 'round'; g.lineJoin = 'round'
  g.beginPath(); g.moveTo(x, y); g.lineTo(x, y - h); g.stroke()
  g.fillStyle = COLORS[0].main; g.strokeStyle = COLORS[0].dark; g.lineWidth = h * 0.05
  g.beginPath(); g.moveTo(x, y - h); g.lineTo(x + h * 0.5, y - h * 0.8); g.lineTo(x, y - h * 0.58); g.closePath(); g.fill(); g.stroke()
}
