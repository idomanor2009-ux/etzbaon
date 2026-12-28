import { rankBy, shuffle, type Ranking } from '../shared/cup.ts'
import { block, drawChar, mark, softDots, TAU, timeLeft } from './art.ts'
import { tapping } from './base/bots.ts'
import { H, type Ctx, type Game, type Sim } from './types.ts'

const COLS = 10             // 0, 5 and 10 are dry land
const colX = (c: number) => 100 + c * 140
const dry = (c: number) => c % 5 === 0
const PAD = 72
const GAP = 300             // between the leaves of one column
const HOP = 0.24
const WET = 1.1
const TIME = 40

type Frog = { id: string; c: number; dir: 1 | -1; y: number; rel: number; hopAt: number; wetUntil: number; safe: number; steps: number; safeSteps: number; trips: number; err: number }
type View = {
  frogs: { id: string; x: number; y: number; r: number; dir: number; wet: boolean }[]
  rows: { y: number }[]
  left: number; hud: Record<string, number>
}

function start(ctx: Ctx): Sim<View> {
  const order = shuffle(ctx.ids, ctx.rng)
  const waves = Array.from({ length: COLS + 1 }, () => ({ w: 1 + ctx.rng() * 0.75, p: ctx.rng() * TAU }))
  /** The first leaf of a column at a time. The others follow at a fixed distance. */
  const leaf = (c: number, t: number) => 150 + Math.sin(t * waves[c].w + waves[c].p) * 130
  /** How far the nearest leaf is from y. */
  const miss = (c: number, y: number, t: number) => { const d = y - leaf(c, t), k = Math.min(2, Math.max(0, Math.round(d / GAP))); return d - k * GAP }
  const frogs: Frog[] = ctx.ids.map(id => ({ id, c: 0, dir: 1, y: H * (order.indexOf(id) + 0.5) / ctx.ids.length, rel: 0, hopAt: -9, wetUntil: 0, safe: 0, steps: 0, safeSteps: 0, trips: 0, err: 25 }))
  const tap = tapping()
  let clock = 0, left = TIME
  let rank: Ranking | null = null
  const of = (id: string) => frogs.find(m => m.id === id)!

  return {
    press(id, i) {
      const m = of(id)
      if (m.hopAt >= 0 || clock < m.wetUntil) return
      if (!dry(m.c)) m.y += leaf(m.c, clock - i.lag) - leaf(m.c, clock)
      m.hopAt = clock - i.lag        // the jump began when the finger touched
      ctx.emit('tap', 0, 0, id)
    },
    release() {},
    step(_dt, t) {
      clock = t
      if (rank) return
      left = Math.max(0, TIME - t)
      for (const m of frogs) {
        if (m.hopAt < 0) {
          if (!dry(m.c)) m.y = leaf(m.c, t) + m.rel
          continue
        }
        const land = m.hopAt + HOP
        if (t < land) continue
        m.hopAt = -9
        m.c += m.dir
        m.steps++
        if (!dry(m.c)) {
          const d = miss(m.c, m.y, land)
          if (Math.abs(d) > PAD + 6) {
            ctx.emit('splash', colX(m.c), m.y, m.id)
            m.c = m.safe; m.steps = m.safeSteps; m.wetUntil = t + WET
            continue
          }
          m.y -= d * 0.5        // settles closer to the middle of the leaf
          m.rel = m.y - leaf(m.c, land)
          m.err = 15 + ctx.rng() * 65
        } else {
          m.safe = m.c; m.safeSteps = m.steps
          m.y = Math.min(H - 60, Math.max(60, m.y))
          if (m.c === 0 || m.c === COLS) { m.dir = m.dir === 1 ? -1 : 1; m.trips++; ctx.emit('point', 0, 0, m.id) }
        }
      }
      if (left === 0) rank = rankBy(ctx.ids, id => [of(id).steps])
    },
    view: () => ({
      frogs: frogs.map(m => {
        const k = m.hopAt >= 0 ? Math.min(1, (clock - m.hopAt) / HOP) : 0
        return { id: m.id, x: Math.round(colX(m.c) + m.dir * 140 * k), y: Math.round(m.y), r: Math.round(44 + Math.sin(k * Math.PI) * 20), dir: m.dir, wet: clock < m.wetUntil }
      }),
      rows: waves.map((_, c) => ({ y: Math.round(leaf(c, clock)) })),
      left: Math.ceil(left), hud: Object.fromEntries(frogs.map(m => [m.id, m.steps])),
    }),
    bot(id) {
      const m = of(id)
      if (m.hopAt >= 0 || clock < m.wetUntil) return tap(id, false)
      const c = m.c + m.dir
      return tap(id, (dry(c) || Math.abs(miss(c, m.y, clock + HOP)) < m.err) && ctx.rng() < 0.13)
    },
    rank: () => rank,
  }
}

export const frog: Game<View> = {
  id: 11, name: 'צפרדע', tint: '#1E8A78',
  how: 'לחיצה קופצת לעלה הבא. מחכים שהעלה יהיה מולכם, אחרת נופלים למים וחוזרים ליבשה.',
  icon(g) { lily(g, 50, 66, 34); drawChar(g, { char: 4, color: 2 }, 50, 46, 24, { look: 0 }) },
  start,
  backdrop(g, box) {
    softDots(g, box, '#2A8FC4', '#3399CE')
    for (const c of [0, 5, 10]) block(g, colX(c) - 66, -40, 132, H + 80, '#5CC46E', '#23773A', 24)
    g.fillStyle = '#23773A'
    g.fillRect(box.x0, box.y0, colX(0) - 60 - box.x0, box.y1 - box.y0); g.fillRect(colX(10) + 60, box.y0, box.x1 - colX(10) - 60, box.y1 - box.y0)
  },
  draw(g, v, f) {
    v.rows.forEach((row, c) => { if (!dry(c)) for (let k = 0; k < 3; k++) lily(g, colX(c), row.y + k * GAP, PAD - 6) })
    for (const m of v.frogs) {
      const who = f.who.get(m.id)!
      if (m.wet && Math.sin(f.t * 22) > 0.2) continue
      if (who.me && !m.wet) {
        // Where I would land.
        g.strokeStyle = '#fff'; g.lineWidth = 6; g.setLineDash([12, 12])
        g.beginPath(); g.moveTo(m.x + m.dir * 58, m.y); g.lineTo(m.x + m.dir * 112, m.y); g.stroke(); g.setLineDash([])
      }
      drawChar(g, who, m.x, m.y, m.r, { look: m.dir > 0 ? 0 : Math.PI, mood: m.wet ? 'sad' : 'happy', squash: who.me && f.since < 0.1 ? 0.3 : 0 })
      mark(g, who, m.x, m.y - m.r, f.t)
    }
    timeLeft(g, v.left)
  },
}

function lily(g: CanvasRenderingContext2D, x: number, y: number, r: number) {
  g.fillStyle = '#8FE08A'; g.strokeStyle = '#2C8A45'; g.lineWidth = r * 0.11; g.lineJoin = 'round'
  g.beginPath(); g.moveTo(x, y); g.arc(x, y, r, -1.2, TAU - 1.75); g.closePath(); g.fill(); g.stroke()
  g.lineWidth = r * 0.05; g.setLineDash([r * 0.16, r * 0.12]); g.beginPath(); g.arc(x, y, r * 0.68, -0.9, TAU - 2); g.stroke(); g.setLineDash([])
}
