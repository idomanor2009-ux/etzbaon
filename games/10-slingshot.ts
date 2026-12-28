import { rankBy, shuffle, type Ranking } from '../shared/cup.ts'
import { COLORS, drawChar, INK, mark, mat, pointer, sequin, TAU, timeLeft } from './art.ts'
import { tapping } from './base/bots.ts'
import { W, type Ctx, type G, type Game, type Sim } from './types.ts'

const Y = 790
const SHOT = 1330
const FALL = 900
const RELOAD = 0.75
const TIME = 40
const MOUTH = 88
const BEAST_Y = 235

type Man = { id: string; x: number; phase: number; shotAt: number; fed: number; miss: number }
type Food = { id: number; p: string; x: number; y: number; vx: number; vy: number; off: boolean }
type View = {
  men: { id: string; mx: number; a: number; ready: boolean }[]
  food: { id: number; p: string; x: number; y: number }[]
  beast: { x: number; open: boolean; yum: boolean }
  left: number; hud: Record<string, number>
}

const beastX = (t: number) => W / 2 + Math.sin(t * 0.62) * 430 + Math.sin(t * 1.47) * 130
const isOpen = (t: number) => t % 2.6 < 1.75

function start(ctx: Ctx): Sim<View> {
  const order = shuffle(ctx.ids, ctx.rng)
  const men: Man[] = ctx.ids.map(id => ({ id, x: W / 2 + (order.indexOf(id) - (ctx.ids.length - 1) / 2) * 330, phase: ctx.rng() * TAU, shotAt: -9, fed: 0, miss: 0 }))
  const tap = tapping()
  let food: Food[] = []
  let next = 1, clock = 0, left = TIME, yumAt = -9
  let rank: Ranking | null = null
  const of = (id: string) => men.find(m => m.id === id)!
  const aim = (m: Man, t: number) => -Math.PI / 2 + Math.sin(t * 1.75 + m.phase) * 0.85

  return {
    press(id, i) {
      const m = of(id)
      if (clock - m.shotAt < RELOAD) return
      m.shotAt = clock
      const a = aim(m, clock - i.lag)
      food.push({ id: next++, p: id, x: m.x + Math.cos(a) * 60, y: Y + Math.sin(a) * 60, vx: Math.cos(a) * SHOT, vy: Math.sin(a) * SHOT, off: false })
      ctx.emit('shoot', 0, 0, id)
    },
    release() {},
    step(dt, t) {
      clock = t
      if (rank) return
      left = Math.max(0, TIME - t)
      const bx = beastX(t)
      for (const q of food) {
        q.vy += FALL * dt
        q.x += q.vx * dt; q.y += q.vy * dt
        if (q.off || Math.hypot(q.x - bx, q.y - BEAST_Y) > MOUTH) continue
        if (isOpen(t)) {
          of(q.p).fed++
          yumAt = t
          q.y = 9999
          ctx.emit('eat', bx, BEAST_Y, q.p)
        } else { q.off = true; q.vy = Math.abs(q.vy) * 0.5; q.vx = (q.x - bx) * 6; of(q.p).miss++; ctx.emit('hit', q.x, q.y, q.p) }
      }
      food = food.filter(q => q.y < 960 && q.x > -100 && q.x < W + 100)
      if (left === 0) rank = rankBy(ctx.ids, id => [of(id).fed, -of(id).miss])
    },
    view: () => ({
      men: men.map(m => ({ id: m.id, mx: m.x, a: +aim(m, clock).toFixed(3), ready: clock - m.shotAt >= RELOAD })),
      food: food.map(q => ({ id: q.id, p: q.p, x: Math.round(q.x), y: Math.round(q.y) })),
      beast: { x: Math.round(beastX(clock)), open: isOpen(clock), yum: clock - yumAt < 0.4 },
      left: Math.ceil(left), hud: Object.fromEntries(men.map(m => [m.id, m.fed])),
    }),
    bot(id) {
      const m = of(id), a = aim(m, clock)
      const vy = Math.sin(a) * SHOT, need = Y - BEAST_Y
      const s = vy * vy - 2 * FALL * need
      if (s < 0 || clock - m.shotAt < RELOAD) return tap(id, false)
      const fly = (-vy - Math.sqrt(s)) / FALL
      const hit = Math.abs(m.x + Math.cos(a) * SHOT * fly - beastX(clock + fly)) < 65
      return tap(id, hit && isOpen(clock + fly) ? ctx.rng() < 0.3 : ctx.rng() < 0.004)
    },
    rank: () => rank,
  }
}

export const slingshot: Game<View> = {
  id: 10, name: 'קלע', tint: '#8E3FA8',
  how: 'הכיוון זז לבד, ולחיצה יורה אוכל. מאכילים את החיה כשהפה שלה פתוח.',
  icon(g) { beast(g, 50, 52, 36, true, false, 0) },
  start,
  backdrop(g, box) { mat(g, box, '#4A2560', '#6B3A87') },
  draw(g, v, f) {
    beast(g, v.beast.x, BEAST_Y, 118, v.beast.open, v.beast.yum, f.t)
    for (const m of v.men) {
      const who = f.who.get(m.id)!, c = COLORS[who.color]
      pointer(g, m.mx, Y, m.a, 78, who.me ? 185 : 150, !m.ready ? '#8C8FB5' : who.me ? '#FFC928' : '#fff')
      // Two rubber bands on a wooden fork.
      g.strokeStyle = '#7A4A14'; g.lineWidth = 20; g.lineCap = 'round'
      g.beginPath(); g.moveTo(m.mx - 58, Y - 30); g.quadraticCurveTo(m.mx - 50, Y + 45, m.mx, Y + 50); g.quadraticCurveTo(m.mx + 50, Y + 45, m.mx + 58, Y - 30); g.stroke()
      g.strokeStyle = c.light; g.lineWidth = 8
      g.beginPath(); g.moveTo(m.mx - 58, Y - 28); g.lineTo(m.mx, Y + 10); g.lineTo(m.mx + 58, Y - 28); g.stroke()
      drawChar(g, who, m.mx, Y + 12, 42, { look: m.a, squash: who.me && f.since < 0.15 ? 0.3 : 0 })
      const y = Y + 84
      if (who.me) { g.fillStyle = '#fff'; mark(g, { ...who, me: false, name: 'אני' }, m.mx, y + 28, f.t) } else mark(g, who, m.mx, y + 28, f.t)
    }
    for (const q of v.food) {
      const c = COLORS[f.who.get(q.p)!.color]
      g.fillStyle = c.main; g.strokeStyle = c.dark; g.lineWidth = 6
      g.beginPath(); g.arc(q.x, q.y, 22, 0, TAU); g.fill(); g.stroke()
      sequin(g, q.x, q.y, 9)
    }
    timeLeft(g, v.left)
  },
}

/** The hungry one: a furry button bag with one zipper mouth. */
function beast(g: G, x: number, y: number, r: number, open: boolean, yum: boolean, t: number) {
  g.save()
  g.translate(x, y + Math.sin(t * 3) * r * 0.04)
  if (yum) g.scale(1.12, 0.92)
  g.lineJoin = 'round'
  g.fillStyle = '#FF9F45'; g.strokeStyle = '#9C4A10'; g.lineWidth = r * 0.09
  for (const s of [-1, 1]) { g.beginPath(); g.moveTo(s * r * 0.35, -r * 0.75); g.lineTo(s * r * 0.85, -r * 1.25); g.lineTo(s * r * 0.95, -r * 0.45); g.closePath(); g.fill(); g.stroke() }
  g.beginPath()
  for (let i = 0; i <= 80; i++) { const a = i / 80 * TAU, d = r * (1.06 + 0.06 * Math.cos(a * 16)); g.lineTo(Math.cos(a) * d * 1.12, Math.sin(a) * d) }
  g.closePath(); g.fill(); g.stroke()
  for (const s of [-1, 1]) {
    g.fillStyle = '#fff'; g.beginPath(); g.arc(s * r * 0.42, -r * 0.5, r * 0.22, 0, TAU); g.fill()
    g.fillStyle = INK; g.beginPath(); g.arc(s * r * 0.42, -r * (open ? 0.44 : 0.5), r * 0.11, 0, TAU); g.fill()
  }
  g.fillStyle = '#6B1430'; g.strokeStyle = INK
  g.beginPath(); g.ellipse(0, r * 0.22, r * 0.68, open ? r * 0.52 : r * 0.07, 0, 0, TAU); g.fill(); g.stroke()
  if (open) { g.fillStyle = '#FF7DC6'; g.beginPath(); g.ellipse(0, r * 0.5, r * 0.36, r * 0.18, 0, 0, TAU); g.fill() }
  g.restore()
}
