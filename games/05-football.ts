import { rankBy, shuffle, type Ranking } from '../shared/cup.ts'
import { COLORS, drawChar, INK, mark, pointer, softDots, TAU, timeLeft } from './art.ts'
import { bump, glide, turnTo, type Body } from './base/arena.ts'
import { tapping } from './base/bots.ts'
import { H, W, type Ctx, type Game, type Sim } from './types.ts'

const X0 = 210, X1 = W - 210, Y0 = 45, Y1 = H - 45
const MOUTH = 185         // half of a goal's width
const R = 46
const SPIN = 2.9
const DASH = 1050
const REST = 0.4
const TIME = 45
/** Goals in order: right, left, top, bottom. nx, ny point out of the pitch. */
const SIDES = [
  { x: X1, y: H / 2, nx: 1, ny: 0 }, { x: X0, y: H / 2, nx: -1, ny: 0 },
  { x: W / 2, y: Y0, nx: 0, ny: -1 }, { x: W / 2, y: Y1, nx: 0, ny: 1 },
]

type Man = Body & { id: string; a: number; side: number; dashAt: number; score: number; goals: number }
type View = {
  men: { id: string; x: number; y: number; a: number; side: number }[]
  ball: { x: number; y: number; a: number; on: boolean }
  left: number; hud: Record<string, number>
}

function start(ctx: Ctx): Sim<View> {
  const order = shuffle(ctx.ids, ctx.rng)
  const men: Man[] = ctx.ids.map(id => {
    const side = order.indexOf(id), s = SIDES[side]
    return { id, side, x: s.x - s.nx * 190, y: s.y - s.ny * 170, vx: 0, vy: 0, r: R, mass: 1, a: Math.atan2(-s.ny, -s.nx), dashAt: -9, score: 0, goals: 0 }
  })
  const ball: Body = { x: W / 2, y: H / 2, vx: 0, vy: 0, r: 36, mass: 0.35 }
  const tap = tapping()
  let clock = 0, left = TIME, freeUntil = 0, spin = 0, stillSince = 0
  let touches: string[] = []
  let rank: Ranking | null = null
  const of = (id: string) => men.find(m => m.id === id)!
  const kickoff = (wait: number) => {
    const a = ctx.rng() * TAU
    Object.assign(ball, { x: W / 2, y: H / 2, vx: Math.cos(a) * 90, vy: Math.sin(a) * 90 })
    freeUntil = clock + wait
    stillSince = clock + wait
    touches = []
  }
  /** Bounces off the lines, except where somebody's goal is open. */
  function lines(b: Body, bounce: number, open: boolean): number {
    for (const [i, s] of SIDES.entries()) {
      const out = (b.x - s.x) * s.nx + (b.y - s.y) * s.ny
      if (out < -b.r) continue
      const along = Math.abs((b.x - s.x) * s.ny + (b.y - s.y) * s.nx)
      if (open && i < men.length && along < MOUTH - b.r * 0.4) { if (out > b.r * 0.4) return i; continue }
      b.x -= s.nx * (out + b.r); b.y -= s.ny * (out + b.r)
      const v = b.vx * s.nx + b.vy * s.ny
      if (v > 0) { b.vx -= (1 + bounce) * v * s.nx; b.vy -= (1 + bounce) * v * s.ny }
    }
    return -1
  }

  return {
    press(id, i) {
      const m = of(id)
      if (clock - m.dashAt < REST) return
      m.a -= SPIN * i.lag
      m.dashAt = clock
      m.vx += Math.cos(m.a) * DASH; m.vy += Math.sin(m.a) * DASH
      ctx.emit('dash', 0, 0, id)
    },
    release() {},
    step(dt, t) {
      clock = t
      if (rank) return
      left = Math.max(0, TIME - t)
      for (const m of men) {
        if (t - m.dashAt > 0.25) m.a += SPIN * dt
        glide(m, dt, 3.4)
        lines(m, 0.3, false)
      }
      men.forEach((a, i) => men.slice(i + 1).forEach(b => bump(a, b, 0.6)))
      if (t >= freeUntil) {
        glide(ball, dt, 0.75)
        spin += Math.hypot(ball.vx, ball.vy) * dt / 40
        for (const m of men) if (bump(m, ball, 0.8) > 60) {
          touches = [m.id, ...touches.filter(id => id !== m.id)]
          ctx.emit('hit', 0, 0)
        }
        const speed = Math.hypot(ball.vx, ball.vy)
        if (speed > 1500) { ball.vx *= 1500 / speed; ball.vy *= 1500 / speed }
        if (speed > 60) stillSince = t
        const goal = lines(ball, 0.85, true)
        if (goal >= 0) {
          const owner = men.find(m => m.side === goal)!
          owner.score--
          const by = touches.find(id => id !== owner.id)
          if (by) { of(by).score++; of(by).goals++ }
          ctx.emit('out', ball.x, ball.y, owner.id)
          if (by) ctx.emit('point', 0, 0, by)
          kickoff(1.2)
        } else if (t - stillSince > 5) kickoff(0.6)      // stuck where nobody can reach it
      }
      if (left === 0) rank = rankBy(ctx.ids, id => [of(id).score, of(id).goals])
    },
    view: () => ({
      men: men.map(m => ({ id: m.id, x: Math.round(m.x), y: Math.round(m.y), a: +m.a.toFixed(3), side: m.side })),
      ball: { x: Math.round(ball.x), y: Math.round(ball.y), a: +spin.toFixed(2), on: clock >= freeUntil },
      left: Math.ceil(left), hud: Object.fromEntries(men.map(m => [m.id, m.score])),
    }),
    bot(id) {
      const m = of(id), s = SIDES[m.side]
      // Get behind the ball, so that the kick sends it to the nearest goal of a rival.
      const bx = ball.x + ball.vx * 0.2, by = ball.y + ball.vy * 0.2
      const goal = SIDES.filter((_, i) => i < men.length && i !== m.side).reduce((a, b) => (Math.hypot(b.x - bx, b.y - by) < Math.hypot(a.x - bx, a.y - by) ? b : a))
      const way = Math.atan2(goal.y - by, goal.x - bx)
      const ready = Math.abs(turnTo(Math.atan2(by - m.y, bx - m.x), way)) < 0.75
      const to = ready ? Math.atan2(by - m.y, bx - m.x) : Math.atan2(by - Math.sin(way) * 150 - m.y, bx - Math.cos(way) * 150 - m.x)
      if (Math.abs(turnTo(to, m.a)) > 0.16) return tap(id, false)
      // Kicking toward my own goal is a bad idea.
      const own = Math.cos(m.a) * s.nx + Math.sin(m.a) * s.ny
      return tap(id, (own < 0.35 || !ready) && clock - m.dashAt > REST && ctx.rng() < 0.6)
    },
    rank: () => rank,
  }
}

export const football: Game<View> = {
  id: 5, name: 'כדורגל', tint: '#2E9E4F',
  how: 'הדמות מסתובבת, ולחיצה מזנקת ובועטת. שומרים על השער שבצבע שלך ומכניסים לאחרים.',
  icon(g) { ball(g, 66, 62, 20, 0.4); drawChar(g, { char: 4, color: 0 }, 32, 46, 24, { look: 0.4, mood: 'fierce' }) },
  start,
  backdrop(g, b) {
    softDots(g, b, '#1C6E38', '#237F43')
    for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#38AE5C' : '#33A355'; g.fillRect(X0 + i * (X1 - X0) / 8, Y0, (X1 - X0) / 8 + 1, Y1 - Y0) }
    g.strokeStyle = '#fff'; g.lineWidth = 7; g.setLineDash([26, 16]); g.lineCap = 'round'
    g.strokeRect(X0, Y0, X1 - X0, Y1 - Y0)
    g.beginPath(); g.arc(W / 2, H / 2, 120, 0, TAU); g.moveTo(W / 2, Y0); g.lineTo(W / 2, Y1); g.stroke()
    g.setLineDash([])
  },
  draw(g, v, f) {
    for (const m of v.men) {
      const s = SIDES[m.side], c = COLORS[f.who.get(m.id)!.color]
      const w = s.nx ? 58 : MOUTH * 2, h = s.nx ? MOUTH * 2 : 40
      const x = s.nx ? (s.nx > 0 ? s.x : s.x - w) : s.x - w / 2, y = s.ny ? (s.ny > 0 ? s.y : s.y - h) : s.y - h / 2
      g.fillStyle = c.main; g.strokeStyle = c.dark; g.lineWidth = 10; g.lineJoin = 'round'
      g.beginPath(); g.roundRect(x, y, w, h, 10); g.fill(); g.stroke()
      g.strokeStyle = 'rgba(255,255,255,.6)'; g.lineWidth = 3
      g.beginPath()
      for (let i = x + 20; i < x + w; i += 20) { g.moveTo(i, y + 4); g.lineTo(i, y + h - 4) }
      for (let j = y + 20; j < y + h; j += 20) { g.moveTo(x + 4, j); g.lineTo(x + w - 4, j) }
      g.stroke()
    }
    for (const m of v.men) pointer(g, m.x, m.y, m.a, 62, m.id === f.me ? 125 : 108, m.id === f.me ? '#FFC928' : '#fff')
    if (v.ball.on) ball(g, v.ball.x, v.ball.y, 36, v.ball.a)
    for (const m of v.men) {
      const who = f.who.get(m.id)!
      drawChar(g, who, m.x, m.y, R, { look: m.a, squash: who.me && f.since < 0.15 ? 0.25 : 0 })
      mark(g, who, m.x, m.y - R - (who.me ? 60 : 0), f.t)
    }
    timeLeft(g, v.left, 110)
  },
}

function ball(g: CanvasRenderingContext2D, x: number, y: number, r: number, a: number) {
  g.save()
  g.translate(x, y)
  g.fillStyle = 'rgba(10,30,20,.3)'; g.beginPath(); g.ellipse(0, r * 0.95, r * 0.85, r * 0.22, 0, 0, TAU); g.fill()
  g.rotate(a)
  g.fillStyle = '#fff'; g.strokeStyle = INK; g.lineWidth = r * 0.16
  g.beginPath(); g.arc(0, 0, r, 0, TAU); g.fill(); g.stroke()
  g.fillStyle = INK
  for (let i = 0; i < 3; i++) { const q = i / 3 * TAU; g.beginPath(); g.arc(Math.cos(q) * r * 0.5, Math.sin(q) * r * 0.5, r * 0.2, 0, TAU); g.fill() }
  g.restore()
}
