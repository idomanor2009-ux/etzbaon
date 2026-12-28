import { shuffle, type Ranking } from '../shared/cup.ts'
import { block, COLORS, drawChar, INK, mark, softDots, TAU } from './art.ts'
import { finishLine, focus, places, progress, raceRank, type Racer } from './base/race.ts'
import { W, type Ctx, type G, type Game, type Sim } from './types.ts'

const TRAPS = 13
const RUN = 345
const LIMIT = 50
const GROUND = 640
const R = 42
const STUN = 0.9

/** z: 0 = up and safe, 1 = down. Every trap has its own width and rhythm. */
type Trap = { id: number; x: number; w: number; k: 'needle' | 'iron' | 'scissors'; period: number; phase: number }
type Man = Racer & { down: boolean; hitAt: number; slot: number; nerve: number }
type View = {
  men: { id: string; x: number; slot: number; hit: boolean; run: boolean }[]
  traps: { id: number; tx: number; w: number; k: Trap['k']; z: number; warn: boolean }[]
  length: number; hud: Record<string, string>
}

const cycle = (q: Trap, t: number) => (t / q.period + q.phase) % 1
/** Safe for 58% of the time, then a fast fall and a slow way up. */
const drop = (u: number) => (u < 0.58 ? 0 : u < 0.64 ? (u - 0.58) / 0.06 : u < 0.82 ? 1 : 1 - (u - 0.82) / 0.18)

function start(ctx: Ctx): Sim<View> {
  const order = shuffle(ctx.ids, ctx.rng)
  const men: Man[] = ctx.ids.map(id => ({ id, x: 0, doneAt: Infinity, down: false, hitAt: -9, slot: order.indexOf(id), nerve: 0.06 + ctx.rng() * 0.12 }))
  const kinds = ['needle', 'iron', 'scissors'] as const
  const traps: Trap[] = []
  for (let i = 0, x = 620; i < TRAPS; i++, x += 440 + ctx.rng() * 160) {
    const k = kinds[Math.floor(ctx.rng() * 3)]
    traps.push({ id: i, x: Math.round(x), k, w: k === 'needle' ? 50 : k === 'iron' ? 130 : 90, period: (k === 'needle' ? 1.7 : 2.3) + ctx.rng() * 0.6, phase: ctx.rng() })
  }
  const length = traps.at(-1)!.x + 420
  let clock = 0
  let rank: Ranking | null = null
  const of = (id: string) => men.find(m => m.id === id)!

  return {
    press(id) { of(id).down = true },
    release(id, i) {
      const m = of(id)
      // Stop where I was when I let go.
      if (m.down && clock - m.hitAt > STUN) m.x -= RUN * Math.min(i.lag, 0.2) * 0.7
      m.down = false
    },
    step(dt, t) {
      clock = t
      if (rank) return
      for (const m of men) {
        if (t - m.hitAt < STUN) continue
        if (m.down || m.doneAt < Infinity) m.x += RUN * dt
        if (m.x >= length && m.doneAt === Infinity) { m.doneAt = t; ctx.emit('point', 0, 0, m.id) }
        const q = traps.find(q => Math.abs(m.x - q.x) < q.w / 2 + R * 0.55 && drop(cycle(q, t)) > 0.6)
        if (!q || m.doneAt < Infinity) continue
        m.hitAt = t
        m.x = q.x - q.w / 2 - 150
        ctx.emit('out', 0, 0, m.id)
      }
      rank = raceRank(men, t, LIMIT)
    },
    view(id) {
      const cam = focus(men, id).x, place = places(men)
      return {
        men: men.map(m => ({ id: m.id, x: Math.round(m.x), slot: m.slot, hit: clock - m.hitAt < STUN, run: m.down })),
        traps: traps.filter(q => q.x > cam - 900 && q.x < cam + 1600).map(q => { const u = cycle(q, clock); return { id: q.id, tx: q.x, w: q.w, k: q.k, z: +drop(u).toFixed(2), warn: u > 0.42 && u < 0.6 } }),
        length, hud: Object.fromEntries(men.map(m => [m.id, `#${place[m.id]}`])),
      }
    },
    bot(id) {
      const m = of(id)
      if (ctx.rng() < 0.02) m.nerve = -0.12 + ctx.rng() * 0.4
      const q = traps.find(q => q.x + q.w / 2 + 30 > m.x)
      if (!q) return true
      const near = q.x - q.w / 2 - R * 0.55 - m.x, far = q.x + q.w / 2 + R * 0.55 - m.x
      if (near > 45 || near < -10) return true
      // Go only if the trap stays up until I am through.
      const a = cycle(q, clock), b = a + (far / RUN + m.nerve - 0.12) / q.period
      return a < 0.5 && b < 0.62 && (m.down || ctx.rng() < 0.2)
    },
    rank: () => rank,
  }
}

export const obstacles: Game<View> = {
  id: 17, name: 'מסלול מכשולים', tint: '#D9822B',
  how: 'החזקה רצה, ועזיבה עוצרת. עוברים מתחת למחטים, למספריים ולמגהצים כשהם למעלה.',
  icon(g) { trap(g, 'scissors', 62, 0.35, 0, false, 0.32, 78); drawChar(g, { char: 5, color: 4 }, 26, 68, 18, { look: 0 }) },
  start,
  backdrop(g, box) { softDots(g, box, '#8A4B7A', '#96568A') },
  draw(g, v, f) {
    const cam = focus(v.men, f.me).x - 430
    const lane = (s: number) => GROUND - 30 + (s - (v.men.length - 1) / 2) * 34
    for (let k = Math.floor((cam - 300) / 300); k * 300 < cam + W + 300; k++) block(g, k * 300 - cam, GROUND + 20, 292, 330, k % 2 ? '#FFB25C' : '#FFA03A', '#9C5A10', 14)
    for (const q of v.traps) {
      const x = q.tx - cam
      g.fillStyle = q.z > 0.6 ? '#FF4B5C' : q.warn ? '#FFC928' : 'rgba(21,35,92,.35)'
      g.beginPath(); g.ellipse(x, GROUND + 40, q.w * 0.75, 22, 0, 0, TAU); g.fill()
    }
    if (v.length - cam < W + 400) finishLine(g, v.length - cam, GROUND - 150, GROUND + 50)
    for (const m of [...v.men].sort((a, b) => a.slot - b.slot)) {
      const who = f.who.get(m.id)!, x = m.x - cam, y = lane(m.slot)
      if (x < -200 || x > W + 300) continue
      const run = m.run && !m.hit
      drawChar(g, who, x, y - (run ? Math.abs(Math.sin(f.t * 15 + m.slot)) * 16 : 0), R, { look: 0, squash: m.hit ? 0.7 : 0, mood: m.hit ? 'sad' : 'happy' })
    }
    for (const q of v.traps) trap(g, q.k, q.tx - cam, q.z, f.t, q.warn, 1, GROUND + 30)
    for (const m of v.men) { const x = m.x - cam; if (x > -200 && x < W + 300) mark(g, f.who.get(m.id)!, x, lane(m.slot) - R - 8 - (m.id === f.me ? 0 : m.slot * 12), f.t) }
    progress(g, v.men, f, v.length)
  },
}

function trap(g: G, k: Trap['k'], x: number, z: number, t: number, warn: boolean, s: number, floor: number) {
  g.save()
  // The tip touches the floor when z is 1.
  g.translate(x + (warn ? Math.sin(t * 60) * 5 : 0), floor - (1 - z) * 260 * s)
  g.scale(s, s)
  g.lineJoin = 'round'; g.lineCap = 'round'; g.lineWidth = 9
  if (k === 'needle') {
    g.fillStyle = '#DCE6FF'; g.strokeStyle = '#5B6B9E'
    g.beginPath(); g.moveTo(0, 0); g.lineTo(17, -90); g.lineTo(17, -700); g.lineTo(-17, -700); g.lineTo(-17, -90); g.closePath(); g.fill(); g.stroke()
  } else if (k === 'iron') {
    g.strokeStyle = INK; g.lineWidth = 16; g.beginPath(); g.moveTo(0, -120); g.lineTo(0, -900); g.stroke()
    g.lineWidth = 9
    g.fillStyle = COLORS[3].main; g.strokeStyle = COLORS[3].dark
    g.beginPath(); g.moveTo(-70, -34); g.quadraticCurveTo(-60, -130, 30, -130); g.lineTo(70, -34); g.closePath(); g.fill(); g.stroke()
    g.fillStyle = '#DCE6FF'; g.beginPath(); g.roundRect(-78, -34, 156, 34, 8); g.fill(); g.stroke()
  } else {
    for (const d of [-1, 1]) {
      g.save()
      g.translate(0, -190); g.rotate(d * (0.42 - z * 0.34))
      g.fillStyle = '#DCE6FF'; g.strokeStyle = '#5B6B9E'
      g.beginPath(); g.moveTo(-15, 0); g.lineTo(0, 190); g.lineTo(15, 0); g.closePath(); g.fill(); g.stroke()
      g.strokeStyle = COLORS[0].main; g.lineWidth = 20; g.beginPath(); g.ellipse(0, -75, 34, 48, 0, 0, TAU); g.stroke()
      g.restore(); g.lineWidth = 9
    }
    g.fillStyle = INK; g.beginPath(); g.arc(0, -190, 11, 0, TAU); g.fill()
  }
  g.restore()
}
