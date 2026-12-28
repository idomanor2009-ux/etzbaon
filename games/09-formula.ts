import { shuffle, type Ranking } from '../shared/cup.ts'
import { car, COLORS, INK, mark, softDots, TAU } from './art.ts'
import { finishLine, focus, places, progress, raceRank, type Racer } from './base/race.ts'
import { W, type Ctx, type G, type Game, type Sim } from './types.ts'

const LENGTH = 25_000
const LIMIT = 48
const HALF = 215          // half of the road's width
const SPEED = 960
const SIDE = 560
const R = 34

/** The middle of the road at a distance. */
const mid = (x: number) => 480 + Math.sin(x / 1150) * 115 + Math.sin(x / 520 + 1) * 45 * Math.min(1, x / 3000)

type Thing = { id: number; x: number; y: number; k: 'cone' | 'oil' | 'boost' }
type Car = Racer & { y: number; vy: number; v: number; down: boolean; spin: number; boost: number; seen: Set<number>; aim: number }
type View = { cars: { id: string; x: number; y: number; a: number; spin: boolean; boost: boolean }[]; things: Thing[]; hud: Record<string, string> }

function start(ctx: Ctx): Sim<View> {
  const order = shuffle(ctx.ids, ctx.rng)
  const cars: Car[] = ctx.ids.map(id => ({ id, x: 0, y: mid(0) + (order.indexOf(id) - (ctx.ids.length - 1) / 2) * 95, vy: 0, v: 0, down: false, spin: 0, boost: 0, seen: new Set(), doneAt: Infinity, aim: 0.6 + ctx.rng() * 0.4 }))
  const things: Thing[] = []
  for (let x = 1500, id = 1; x < LENGTH - 600; x += 400 + ctx.rng() * 330) {
    const q = ctx.rng(), side = (ctx.rng() - 0.5) * 2 * (HALF - 60)
    things.push({ id: id++, x: Math.round(x), y: Math.round(mid(x) + side), k: q < 0.52 ? 'cone' : q < 0.72 ? 'oil' : 'boost' })
  }
  let rank: Ranking | null = null
  const of = (id: string) => cars.find(c => c.id === id)!

  return {
    press(id) { of(id).down = true },
    release(id) { of(id).down = false },
    step(dt, t) {
      if (rank) return
      for (const c of cars) {
        c.spin = Math.max(0, c.spin - dt); c.boost = Math.max(0, c.boost - dt)
        let top = c.doneAt < Infinity ? 500 : c.spin ? 260 : c.boost ? SPEED * 1.45 : SPEED
        c.vy += ((c.down ? -SIDE : SIDE) - c.vy) * Math.min(1, 7 * dt)
        c.y += c.vy * dt
        const off = c.y - mid(c.x), edge = HALF - R
        if (Math.abs(off) > edge) {
          c.y = mid(c.x) + Math.sign(off) * edge
          c.vy = 0
          top *= 0.62       // scraping along the fence
        }
        c.v += (top - c.v) * Math.min(1, (top < c.v ? 5 : 1.9) * dt)
        c.x += c.v * dt
        for (const q of things) {
          if (Math.abs(q.x - c.x) > 48 || Math.abs(q.y - c.y) > (q.k === 'boost' ? 70 : 58) || c.seen.has(q.id)) continue
          c.seen.add(q.id)
          if (q.k === 'boost') { c.boost = 1.1; ctx.emit('eat', 0, 0, c.id) }
          else { c.spin = q.k === 'oil' ? 0.6 : 0.8; ctx.emit('hit', 0, 0, c.id) }
        }
        if (c.x >= LENGTH && c.doneAt === Infinity) { c.doneAt = t; ctx.emit('point', 0, 0, c.id) }
      }
      rank = raceRank(cars, t, LIMIT)
    },
    view(id) {
      const cam = focus(cars, id).x, place = places(cars)
      return {
        cars: cars.map(c => ({ id: c.id, x: Math.round(c.x), y: Math.round(c.y), a: +(c.spin ? c.spin * 15 : Math.atan2(c.vy, 1300)).toFixed(2), spin: c.spin > 0, boost: c.boost > 0 })),
        things: things.filter(q => q.x > cam - 600 && q.x < cam + 1700),
        hud: Object.fromEntries(cars.map(c => [c.id, `#${place[c.id]}`])),
      }
    },
    bot(id) {
      const c = of(id)
      // Late to notice some of the obstacles.
      if (ctx.rng() < 0.015) c.aim = 0.25 + ctx.rng() * 0.75
      let want = mid(c.x + 260)
      const q = things.find(q => q.x > c.x + 20 && q.x < c.x + 620 * c.aim)
      if (q?.k === 'boost') want = q.y
      else if (q && Math.abs(q.y - c.y) < 95) want = q.y > mid(q.x) ? q.y - 135 : q.y + 135
      return c.y + c.vy * 0.12 > want
    },
    rank: () => rank,
  }
}

export const formula: Game<View> = {
  id: 9, name: 'פורמולה', tint: '#D12F4B',
  how: 'החזקה פונה למעלה, ועזיבה פונה למטה. מתחמקים ממכשולים ועולים על החצים הצהובים.',
  icon(g) {
    g.save(); g.translate(50, 54); g.rotate(-0.25); g.fillStyle = '#4B5163'; g.fillRect(-60, -24, 120, 48)
    g.strokeStyle = '#fff'; g.lineWidth = 3; g.setLineDash([10, 8]); g.beginPath(); g.moveTo(-60, 0); g.lineTo(60, 0); g.stroke(); g.restore()
    car(g, { char: 3, color: 1 }, 52, 52, -0.25, 22)
  },
  start,
  backdrop(g, box) { softDots(g, box, '#2F9E54', '#38AE60') },
  draw(g, v, f) {
    const cam = focus(v.cars, f.me).x - 330
    const edge = (s: number) => { for (let x = -300; x <= W + 300; x += 50) g.lineTo(x, mid(x + cam) + s * HALF) }
    g.beginPath(); edge(-1)
    for (let x = W + 300; x >= -300; x -= 50) g.lineTo(x, mid(x + cam) + HALF)
    g.closePath(); g.fillStyle = '#4B5163'; g.fill()
    g.lineCap = 'butt'
    for (const s of [-1, 1]) {
      g.strokeStyle = '#fff'; g.lineWidth = 20; g.beginPath(); edge(s); g.stroke()
      g.strokeStyle = '#FF4B5C'; g.setLineDash([60, 60]); g.lineDashOffset = cam; g.beginPath(); edge(s); g.stroke(); g.setLineDash([])
    }
    g.strokeStyle = 'rgba(255,255,255,.5)'; g.lineWidth = 7; g.setLineDash([70, 80]); g.beginPath(); edge(0); g.stroke(); g.setLineDash([]); g.lineDashOffset = 0
    if (LENGTH - cam < W + 400) finishLine(g, LENGTH - cam, mid(LENGTH) - HALF, mid(LENGTH) + HALF)
    for (const q of v.things) thing(g, q.k, q.x - cam, q.y)
    for (const c of [...v.cars].sort((a, b) => +(a.id === f.me) - +(b.id === f.me))) {
      const x = c.x - cam, who = f.who.get(c.id)!
      if (x < -200 || x > W + 300) continue
      if (c.boost) {
        g.fillStyle = '#FFC928'
        g.beginPath(); g.moveTo(x - 45, c.y - 16); g.lineTo(x - 110 - Math.sin(f.t * 60) * 18, c.y); g.lineTo(x - 45, c.y + 16); g.fill()
      }
      car(g, who, x, c.y, c.a, R + 4, c.spin ? 'sad' : c.boost ? 'wow' : 'happy')
      mark(g, who, x, c.y - 38, f.t)
    }
    progress(g, v.cars, f, LENGTH)
  },
}

function thing(g: G, k: Thing['k'], x: number, y: number) {
  g.lineJoin = 'round'
  if (k === 'boost') {
    g.strokeStyle = '#FFC928'; g.lineWidth = 17; g.lineCap = 'round'
    for (const d of [-32, 0, 32]) { g.beginPath(); g.moveTo(x + d - 14, y - 34); g.lineTo(x + d + 14, y); g.lineTo(x + d - 14, y + 34); g.stroke() }
  } else if (k === 'oil') {
    g.fillStyle = INK; g.beginPath(); g.ellipse(x, y, 52, 34, 0.2, 0, TAU); g.ellipse(x + 34, y + 20, 22, 15, 0, 0, TAU); g.fill()
    g.fillStyle = '#A866FF'; g.globalAlpha = 0.6; g.beginPath(); g.ellipse(x - 14, y - 8, 20, 9, 0.3, 0, TAU); g.fill(); g.globalAlpha = 1
  } else {
    g.fillStyle = COLORS[0].main; g.strokeStyle = COLORS[0].dark; g.lineWidth = 7
    g.beginPath(); g.roundRect(x - 34, y + 18, 68, 16, 5); g.fill(); g.stroke()
    g.beginPath(); g.moveTo(x - 22, y + 18); g.lineTo(x, y - 42); g.lineTo(x + 22, y + 18); g.closePath(); g.fill(); g.stroke()
    g.strokeStyle = '#fff'; g.lineWidth = 9; g.beginPath(); g.moveTo(x - 12, y - 2); g.lineTo(x + 12, y - 2); g.stroke()
  }
}
