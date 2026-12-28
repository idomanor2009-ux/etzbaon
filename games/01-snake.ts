import { rankBy, type Ranking } from '../shared/cup.ts'
import { ringSpots, turnTo } from './base/arena.ts'
import { heats, type HeatView } from './base/heats.ts'
import { COLORS, drawChar, meMark, sequin, softDots, tag, TAU } from './art.ts'
import { H, W, type Ctx, type Game, type Sim } from './types.ts'

const SPEED = 265
const TURN = 3.5
const HEAD = 34
const BODY = 21
const GAP = 26          // distance between the body points we send
const START_LEN = 170
const GROW = 44
const MAX_LEN = 1300
const TIME = 30

type Snake = { id: string; x: number; y: number; a: number; dir: 1 | -1; down: boolean; len: number; ate: number; trail: number[]; diedAt: number }
type Star = { id: number; x: number; y: number; big: boolean }
type View = {
  snakes: { id: string; x: number; y: number; a: number; dir: number; pts: number[]; dead: boolean }[]
  stars: Star[]
  left: number
  hud: Record<string, number>
}

/** Points along the trail at fixed distances behind the head, so point i always means the same place on the body. */
function bodyPoints(s: Snake): number[] {
  const out: number[] = []
  let px = s.x, py = s.y, need = GAP, room = s.len
  for (let i = s.trail.length - 2; i >= 0 && room > 0; i -= 2) {
    let dx = s.trail[i] - px, dy = s.trail[i + 1] - py
    let d = Math.hypot(dx, dy)
    while (d >= need && room > 0) {
      px += dx / d * need
      py += dy / d * need
      out.push(Math.round(px), Math.round(py))
      room -= GAP
      dx = s.trail[i] - px; dy = s.trail[i + 1] - py
      d = Math.hypot(dx, dy)
      need = GAP
    }
    need -= d
    px = s.trail[i]; py = s.trail[i + 1]
  }
  return out
}

function bout(ctx: Ctx): Sim<View> {
  const spots = ringSpots(ctx.ids, W / 2, H / 2, 560, 270, ctx.rng)
  const snakes: Snake[] = ctx.ids.map(id => ({ id, ...spots.get(id)!, dir: 1, down: false, len: START_LEN, ate: 0, trail: [], diedAt: Infinity }))
  const bodies = new Map<string, number[]>()
  const stars: Star[] = []
  let nextStar = 1
  let left = TIME
  let rank: Ranking | null = null

  const addStar = (x = 90 + ctx.rng() * (W - 180), y = 90 + ctx.rng() * (H - 180), big = ctx.rng() < 0.15) =>
    stars.push({ id: nextStar++, x: Math.round(x), y: Math.round(y), big })
  while (stars.length < 5 + ctx.ids.length) addStar()
  for (const s of snakes) {
    // A straight tail behind the head from the first moment.
    for (let d = START_LEN + GAP; d > 0; d -= 9) s.trail.push(s.x - Math.cos(s.a) * d, s.y - Math.sin(s.a) * d)
    bodies.set(s.id, bodyPoints(s))
  }
  const of = (id: string) => snakes.find(s => s.id === id)!

  return {
    press(id) { of(id).down = true },
    release(id) {
      const s = of(id)
      if (s.down) s.dir = s.dir === 1 ? -1 : 1
      s.down = false
    },
    step(dt, t) {
      if (rank) return
      left = Math.max(0, TIME - t)
      const alive = snakes.filter(s => s.diedAt === Infinity)
      for (const s of alive) {
        if (s.down) s.a += s.dir * TURN * dt
        s.trail.push(s.x, s.y)
        s.x += Math.cos(s.a) * SPEED * dt
        s.y += Math.sin(s.a) * SPEED * dt
        if (s.x < HEAD || s.x > W - HEAD) { s.a = Math.PI - s.a; s.x = Math.min(Math.max(s.x, HEAD), W - HEAD) }
        if (s.y < HEAD || s.y > H - HEAD) { s.a = -s.a; s.y = Math.min(Math.max(s.y, HEAD), H - HEAD) }
        if (s.trail.length > 400) s.trail.splice(0, 60)
        bodies.set(s.id, bodyPoints(s))
        for (let i = stars.length - 1; i >= 0; i--) {
          const star = stars[i]
          if (Math.hypot(star.x - s.x, star.y - s.y) > HEAD + (star.big ? 34 : 24)) continue
          stars.splice(i, 1)
          const worth = star.big ? 3 : 1
          s.ate += worth
          s.len = Math.min(MAX_LEN, s.len + GROW * worth)
          ctx.emit('eat', star.x, star.y, s.id)
        }
      }
      // Everyone moves first and only then we check hits, so seat order never decides who dies.
      const dead = alive.filter(s => alive.some(o => {
        if (o === s) return false
        if (Math.hypot(o.x - s.x, o.y - s.y) < HEAD * 1.7) return true
        const b = bodies.get(o.id)!
        for (let i = 0; i < b.length; i += 2) if (Math.hypot(b[i] - s.x, b[i + 1] - s.y) < HEAD + BODY - 8) return true
        return false
      }))
      for (const s of dead) {
        s.diedAt = t
        ctx.emit('out', s.x, s.y, s.id)
        const b = bodies.get(s.id)!
        for (let i = 4; i < b.length; i += 10) addStar(b[i], b[i + 1], false)
        bodies.set(s.id, [])
      }
      while (stars.length < 5 + ctx.ids.length) addStar()
      if (alive.length - dead.length <= 1 || left === 0) rank = rankBy(ctx.ids, id => [of(id).diedAt, of(id).ate])
    },
    view: () => ({
      snakes: snakes.map(s => ({
        id: s.id, x: Math.round(s.x), y: Math.round(s.y), a: +s.a.toFixed(3), dir: s.dir, pts: bodies.get(s.id)!, dead: s.diedAt < Infinity,
      })),
      stars,
      left: Math.ceil(left),
      hud: Object.fromEntries(snakes.map(s => [s.id, s.ate])),
    }),
    bot(id) {
      const s = of(id)
      if (s.diedAt < Infinity) return false
      const star = stars.reduce((a, b) => (Math.hypot(b.x - s.x, b.y - s.y) < Math.hypot(a.x - s.x, a.y - s.y) ? b : a))
      // A rival's body ahead matters more than any star.
      const px = s.x + Math.cos(s.a) * 130, py = s.y + Math.sin(s.a) * 130
      const danger = snakes.some(o => o !== s && o.diedAt === Infinity && bodies.get(o.id)!.some((v, i, b) => i % 2 === 0 && Math.hypot(v - px, b[i + 1] - py) < 95))
      if (danger) return true
      const err = turnTo(Math.atan2(star.y - s.y, star.x - s.x), s.a)
      if (Math.abs(err) < 0.2) return false
      return Math.sign(err) === s.dir || !s.down
    },
    rank: () => rank,
  }
}

export const snake: Game<HeatView<View>> = {
  id: 1,
  name: 'נחשים',
  how: 'החזקה פונה, וכל לחיצה מחליפה צד. אוכלים כוכבים, ומי שנוגע בגוף של יריב נפסל.',
  tint: '#4A2C82',
  icon(g) {
    g.lineCap = 'round'; g.lineJoin = 'round'
    for (const [w, c] of [[26, COLORS[2].dark], [18, COLORS[2].main]] as const) {
      g.strokeStyle = c; g.lineWidth = w
      g.beginPath(); g.moveTo(18, 74); g.bezierCurveTo(40, 98, 48, 40, 62, 58); g.stroke()
    }
    drawChar(g, { char: 0, color: 2 }, 64, 50, 19, { look: -0.8 })
    sequin(g, 82, 22, 13)
  },
  start: ctx => heats(ctx, () => bout(ctx)),
  backdrop(g, box) {
    softDots(g, box, '#38206B', '#4A2C82')
    g.fillStyle = '#4A2C82'
    g.beginPath(); g.roundRect(0, 0, W, H, 60); g.fill()
    g.strokeStyle = '#FFC928'; g.lineWidth = 7; g.setLineDash([26, 18]); g.lineCap = 'round'
    g.beginPath(); g.roundRect(12, 12, W - 24, H - 24, 50); g.stroke()
    g.setLineDash([])
    g.fillStyle = 'rgba(255,255,255,.06)'
    for (let x = 80; x < W; x += 80) for (let y = 90; y < H; y += 80) { g.beginPath(); g.arc(x, y, 5, 0, TAU); g.fill() }
  },
  draw(g, v, f) {
    for (const s of v.stars) sequin(g, s.x, s.y, (s.big ? 34 : 23) * (1 + Math.sin(f.t * 4 + s.id) * 0.07), f.t + s.id)
    g.lineCap = 'round'; g.lineJoin = 'round'
    const alive = v.snakes.filter(s => !s.dead)
    for (const s of alive) {
      const c = COLORS[f.who.get(s.id)!.color]
      const line = () => {
        g.beginPath(); g.moveTo(s.x, s.y)
        for (let i = 0; i < s.pts.length; i += 2) g.lineTo(s.pts[i], s.pts[i + 1])
        g.stroke()
      }
      g.strokeStyle = c.dark; g.lineWidth = BODY * 2 + 8; line()
      g.strokeStyle = c.main; g.lineWidth = BODY * 2 - 4; line()
      g.strokeStyle = c.light; g.lineWidth = 7; g.setLineDash([14, 20]); line(); g.setLineDash([])
    }
    for (const s of alive) {
      const who = f.who.get(s.id)!
      const press = who.me && f.down
      drawChar(g, who, s.x, s.y, HEAD, { look: s.a, squash: press ? 0.12 : 0 })
      if (who.me) {
        turnArrow(g, s.x, s.y, s.a, s.dir, press)
        meMark(g, s.x, s.y - HEAD, f.t)
      } else tag(g, who, s.x, s.y - HEAD - 16)
    }
  },
}

/** Shows which way the next press will turn. */
function turnArrow(g: CanvasRenderingContext2D, x: number, y: number, a: number, dir: number, on: boolean) {
  g.save()
  g.translate(x, y); g.rotate(a); g.scale(1, dir)
  g.strokeStyle = on ? '#FFC928' : 'rgba(255,255,255,.85)'
  g.fillStyle = g.strokeStyle
  g.lineWidth = on ? 11 : 8
  g.beginPath(); g.arc(0, 0, 68, -0.1, 0.75); g.stroke()
  g.translate(Math.cos(0.85) * 68, Math.sin(0.85) * 68); g.rotate(0.85 + Math.PI / 2)
  g.beginPath(); g.moveTo(16, 0); g.lineTo(-8, -15); g.lineTo(-8, 15); g.fill()
  g.restore()
}
