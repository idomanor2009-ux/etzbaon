import { rankBy, type Ranking } from '../shared/cup.ts'
import { COLORS, drawChar, INK, mark, sequin, softDots, TAU, timeLeft } from './art.ts'
import { bump, glide, inside, ringSpots, turnTo, type Body, type Rect } from './base/arena.ts'
import { tapping } from './base/bots.ts'
import { heats, type HeatView } from './base/heats.ts'
import { H, W, type Ctx, type G, type Game, type Sim } from './types.ts'

const R = 42
const SPIN = 2.5
const KICK = 250          // every shot pushes the ship backwards
const SHOT = 780
const RELOAD = 0.28
const LIVES = 4
const TIME = 32
const FIELD: Rect = { x: 0, y: 0, w: W, h: H }
const POWERS = ['triple', 'shield', 'big'] as const

type Power = (typeof POWERS)[number]
type Ship = Body & { id: string; a: number; hp: number; shotAt: number; hurtAt: number; outAt: number; power: Power | null; ammo: number }
type Bolt = Body & { id: number; p: string; age: number }
type View = {
  ships: { id: string; x: number; y: number; a: number; hp: number; hurt: boolean; power: Power | null }[]
  bolts: { id: number; x: number; y: number; p: string; s: number }[]
  gifts: { id: number; x: number; y: number; k: Power }[]
  left: number; hud: Record<string, string>
}

function bout(ctx: Ctx): Sim<View> {
  const spots = ringSpots(ctx.ids, W / 2, H / 2, 580, 300, ctx.rng)
  const ships: Ship[] = ctx.ids.map(id => ({ id, ...spots.get(id)!, vx: 0, vy: 0, r: R, mass: 1, hp: LIVES, shotAt: -9, hurtAt: -9, outAt: Infinity, power: null, ammo: 0 }))
  const tap = tapping()
  let bolts: Bolt[] = []
  let gifts: { id: number; x: number; y: number; k: Power }[] = []
  let next = 1, clock = 0, left = TIME, giftAt = 3
  let rank: Ranking | null = null
  const of = (id: string) => ships.find(s => s.id === id)!

  return {
    press(id, i) {
      const s = of(id)
      if (s.outAt < Infinity || clock - s.shotAt < RELOAD) return
      s.shotAt = clock
      s.a -= SPIN * i.lag
      const big = s.power === 'big'
      for (const d of s.power === 'triple' ? [-0.24, 0, 0.24] : [0]) {
        const c = Math.cos(s.a + d), n = Math.sin(s.a + d)
        bolts.push({ id: next++, p: id, x: s.x + c * R, y: s.y + n * R, vx: c * SHOT, vy: n * SHOT, r: big ? 34 : 13, mass: 1, age: 0 })
      }
      if (s.power && s.power !== 'shield' && --s.ammo <= 0) s.power = null
      s.vx -= Math.cos(s.a) * KICK; s.vy -= Math.sin(s.a) * KICK
      ctx.emit('shoot', 0, 0, id)
    },
    release() {},
    step(dt, t) {
      clock = t
      if (rank) return
      left = Math.max(0, TIME - t)
      const alive = ships.filter(s => s.outAt === Infinity)
      for (const s of alive) { s.a += SPIN * dt; glide(s, dt, 0.7); inside(s, FIELD, 0.7) }
      alive.forEach((a, i) => alive.slice(i + 1).forEach(b => bump(a, b, 0.8)))
      if (t >= giftAt && gifts.length < 3) {
        giftAt = t + 3.5
        gifts.push({ id: next++, x: Math.round(180 + ctx.rng() * (W - 360)), y: Math.round(150 + ctx.rng() * (H - 300)), k: POWERS[Math.floor(ctx.rng() * 3)] })
      }
      for (const s of alive) gifts = gifts.filter(q => {
        if (Math.hypot(q.x - s.x, q.y - s.y) > R + 34) return true
        s.power = q.k; s.ammo = 4
        ctx.emit('eat', q.x, q.y, s.id)
        return false
      })
      for (const b of bolts) {
        b.x += b.vx * dt; b.y += b.vy * dt; b.age += dt
        const hit = alive.find(s => s.id !== b.p && s.outAt === Infinity && t - s.hurtAt > 0.6 && Math.hypot(s.x - b.x, s.y - b.y) < R + b.r)
        if (!hit) continue
        b.age = 9
        hit.vx += b.vx * 0.35; hit.vy += b.vy * 0.35
        hit.hurtAt = t
        if (hit.power === 'shield') { hit.power = null; ctx.emit('hit', b.x, b.y); continue }
        hit.hp--
        ctx.emit(hit.hp ? 'hit' : 'out', hit.x, hit.y, hit.id)
        if (!hit.hp) hit.outAt = t
      }
      bolts = bolts.filter(b => b.age < 2 && b.x > -40 && b.x < W + 40 && b.y > -40 && b.y < H + 40)
      if (left === 0 || ships.filter(s => s.outAt === Infinity).length <= 1) rank = rankBy(ctx.ids, id => [of(id).outAt, of(id).hp])
    },
    view: () => ({
      ships: ships.map(s => ({ id: s.id, x: Math.round(s.x), y: Math.round(s.y), a: +s.a.toFixed(3), hp: s.hp, hurt: clock - s.hurtAt < 0.6, power: s.power })),
      bolts: bolts.map(b => ({ id: b.id, x: Math.round(b.x), y: Math.round(b.y), p: b.p, s: b.r })),
      gifts, left: Math.ceil(left), hud: Object.fromEntries(ships.map(s => [s.id, `${s.hp}♥`])),
    }),
    bot(id) {
      const s = of(id)
      const aimed = ships.some(o => {
        if (o === s || o.outAt < Infinity) return false
        const fly = Math.hypot(o.x - s.x, o.y - s.y) / SHOT
        return Math.abs(turnTo(Math.atan2(o.y + o.vy * fly - s.y, o.x + o.vx * fly - s.x), s.a)) < 0.12
      })
      return tap(id, aimed && s.outAt === Infinity && clock - s.shotAt > RELOAD && ctx.rng() < 0.35)
    },
    rank: () => rank,
  }
}

export const space: Game<HeatView<View>> = {
  id: 16, name: 'קרב חלל', tint: '#2A2F6E',
  how: 'החללית מסתובבת. כל לחיצה יורה וגם דוחפת אחורה. אוספים כוחות, ואחרי 4 פגיעות נפסלים.',
  icon(g) { sequin(g, 18, 22, 7); sequin(g, 84, 74, 6); ship(g, { char: 0, color: 3 }, 50, 52, -0.7, 24, 0) },
  start: ctx => heats(ctx, () => bout(ctx)),
  backdrop(g, box) {
    softDots(g, box, '#161A45', '#1B2052')
    for (let i = 0; i < 90; i++) {
      // Fixed pattern, the same on every phone.
      const x = box.x0 + (i * 733 % 1000) / 1000 * (box.x1 - box.x0), y = (i * 389 % 1000) / 1000 * H
      if (i % 9 === 0) sequin(g, x, y, 9, i)
      else { g.fillStyle = 'rgba(255,255,255,.6)'; g.beginPath(); g.arc(x, y, 2 + i % 3, 0, TAU); g.fill() }
    }
    g.strokeStyle = '#FFC928'; g.lineWidth = 6; g.setLineDash([22, 18]); g.strokeRect(4, 4, W - 8, H - 8); g.setLineDash([])
  },
  draw(g, v, f) {
    for (const q of v.gifts) {
      g.fillStyle = '#fff'; g.strokeStyle = '#A62A72'; g.lineWidth = 8
      g.beginPath(); g.arc(q.x, q.y, 36 + Math.sin(f.t * 5) * 3, 0, TAU); g.fill(); g.stroke()
      power(g, q.k, q.x, q.y)
    }
    for (const b of v.bolts) {
      const c = COLORS[f.who.get(b.p)!.color]
      g.fillStyle = c.light; g.strokeStyle = c.main; g.lineWidth = 7
      g.beginPath(); g.arc(b.x, b.y, b.s, 0, TAU); g.fill(); g.stroke()
    }
    for (const s of v.ships) {
      if (s.hp <= 0) continue
      const who = f.who.get(s.id)!
      g.globalAlpha = s.hurt && Math.sin(f.t * 40) > 0 ? 0.35 : 1
      ship(g, who, s.x, s.y, s.a, R, who.me && f.since < 0.12 ? 1 : 0)
      g.globalAlpha = 1
      if (s.power === 'shield') { g.strokeStyle = '#7DF3FF'; g.lineWidth = 8; g.beginPath(); g.arc(s.x, s.y, R + 22, 0, TAU); g.stroke() }
      else if (s.power) { g.fillStyle = '#fff'; g.beginPath(); g.arc(s.x + 58, s.y + 46, 24, 0, TAU); g.fill(); g.save(); g.translate(s.x + 58, s.y + 46); g.scale(0.65, 0.65); power(g, s.power, 0, 0); g.restore() }
      for (let i = 0; i < s.hp; i++) { g.fillStyle = '#FF7DC6'; g.strokeStyle = INK; g.lineWidth = 4; g.beginPath(); g.arc(s.x + (i - (s.hp - 1) / 2) * 24, s.y + R + 30, 9, 0, TAU); g.fill(); g.stroke() }
      mark(g, who, s.x, s.y - R - 16, f.t)
    }
    timeLeft(g, v.left)
  },
}

function power(g: G, k: Power, x: number, y: number) {
  g.fillStyle = INK; g.strokeStyle = INK; g.lineWidth = 7; g.lineCap = 'round'
  if (k === 'triple') for (const a of [-0.5, 0, 0.5]) { g.beginPath(); g.moveTo(x - 14, y); g.lineTo(x - 14 + Math.cos(a) * 32, y + Math.sin(a) * 32); g.stroke() }
  else if (k === 'big') { g.beginPath(); g.arc(x, y, 18, 0, TAU); g.fill() }
  else { g.beginPath(); g.moveTo(x - 17, y - 16); g.lineTo(x + 17, y - 16); g.quadraticCurveTo(x + 17, y + 12, x, y + 21); g.quadraticCurveTo(x - 17, y + 12, x - 17, y - 16); g.stroke() }
}

function ship(g: G, who: { char: number; color: number }, x: number, y: number, a: number, r: number, flash: number) {
  const c = COLORS[who.color]
  g.save()
  g.translate(x, y); g.rotate(a)
  g.lineJoin = 'round'; g.lineWidth = r * 0.12
  g.fillStyle = c.dark; g.strokeStyle = c.dark
  g.beginPath(); g.moveTo(-r * 0.2, 0); g.lineTo(-r * 1.15, -r * 1.05); g.lineTo(-r * 0.75, 0); g.lineTo(-r * 1.15, r * 1.05); g.closePath(); g.fill(); g.stroke()
  g.fillStyle = c.light
  g.beginPath(); g.moveTo(r * 1.45, 0); g.quadraticCurveTo(r * 0.6, -r * 0.95, -r * 0.8, -r * 0.6); g.lineTo(-r * 0.8, r * 0.6); g.quadraticCurveTo(r * 0.6, r * 0.95, r * 1.45, 0); g.fill(); g.stroke()
  if (flash) { g.fillStyle = '#FFC928'; g.beginPath(); g.arc(r * 1.6, 0, r * 0.35, 0, TAU); g.fill() }
  g.restore()
  drawChar(g, who, x, y, r * 0.6, { look: a, mood: 'fierce' })
}
