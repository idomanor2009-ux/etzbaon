import { rankBy, type Ranking } from '../shared/cup.ts'
import { checks, denim, drawChar, hoop, INK, label, mark, TAU } from './art.ts'
import { tapping } from './base/bots.ts'
import { W, type Ctx, type G, type Game, type Sim } from './types.ts'

const TURNS = 4
const REST = 2700
const LATE = 2500       // after the target, whoever has not pressed yet gets the worst result
const TRAVEL = 600

type View = {
  turn: number; target: number; startAt: number; hideAt: number
  pressed: Record<string, boolean>
  /** Only after everyone pressed: how far each one was, in ms. */
  off: Record<string, number> | null
  best: string | null; hud: Record<string, number>
}

function start(ctx: Ctx): Sim<View> {
  const pts: Record<string, number> = Object.fromEntries(ctx.ids.map(id => [id, 0]))
  const total: Record<string, number> = Object.fromEntries(ctx.ids.map(id => [id, 0]))
  const tap = tapping()
  let turn = 0, target = 0, startAt = 0, hideAt = 0, clock = 0, next = 0
  let at: Record<string, number> = {}
  let plan: Record<string, number> = {}
  let off: Record<string, number> | null = {}
  let best: string | null = null
  let rank: Ranking | null = null

  return {
    press(id, i) {
      if (off || at[id] !== undefined || i.at < startAt + 200) return
      at[id] = i.at
      ctx.emit('tap', 0, 0, id)
    },
    release() {},
    step(_dt, _t, now) {
      clock = now
      if (rank) return
      if (off) {
        if (now < next) return
        if (turn === TURNS) { rank = rankBy(ctx.ids, id => [pts[id], -total[id]]); return }
        turn++
        target = Math.round((3.4 + ctx.rng() * 3.4) * 2) * 500
        startAt = now + 1300
        hideAt = startAt + target * (0.35 + ctx.rng() * 0.15)
        at = {}; off = null; best = null
        plan = Object.fromEntries(ctx.ids.map(id => [id, startAt + target + (ctx.rng() + ctx.rng() - 1) * 750]))
        return
      }
      const end = startAt + target
      const all = ctx.ids.every(id => at[id] !== undefined)
      if (!(all && now > end + 300) && now < end + LATE + TRAVEL) return
      off = Object.fromEntries(ctx.ids.map(id => [id, Math.round(Math.min(LATE, (at[id] ?? Infinity) - end))]))
      const order = rankBy(ctx.ids, id => [-Math.abs(off![id])])
      let below = ctx.ids.length
      for (const group of order) {
        below -= group.length
        for (const id of group) { if (at[id] !== undefined) pts[id] += below + 1; total[id] += Math.abs(off[id]) }
      }
      best = order[0].length === 1 ? order[0][0] : null
      if (best) ctx.emit('point', W / 2, 330, best)
      next = now + REST
    },
    view: () => ({ turn: Math.max(1, turn), target, startAt, hideAt, pressed: Object.fromEntries(Object.keys(at).map(id => [id, true])), off, best, hud: pts }),
    bot: id => tap(id, !off && at[id] === undefined && clock >= plan[id]),
    rank: () => rank,
  }
}

const X = W / 2, Y = 300, R = 225

export const stopClock: Game<View> = {
  id: 12, name: 'עצור את השעון', tint: '#2F7D8C',
  how: 'לוחצים כשהשעון מגיע לזמן היעד. באמצע המחוג נעלם, אז סופרים בלב.',
  icon(g) { hoop(g, 50, 52, 36, 7); face(g, 50, 52, 33, 0.8, true) },
  start,
  backdrop(g, box) { denim(g, box) },
  draw(g, _v, f, v) {
    checks(g, X, Y, R)
    hoop(g, X, Y, R + 8, 24)
    const run = Math.max(0, f.now - v.startAt), hidden = f.now > v.hideAt && !v.off
    // One full turn of the hand is exactly the target time, so the goal is the top of the clock.
    face(g, X, Y, R, v.off ? 0 : run / v.target * TAU, !hidden)
    if (v.target) label(g, `${(v.target / 1000).toFixed(1)} שניות`, X, Y - 70, 62, '#FFC928')
    if (!v.off && v.target) label(g, hidden ? '?' : f.now < v.startAt ? 'מתכוננים' : (run / 1000).toFixed(1), X, Y + 80, 62, '#fff')
    label(g, `תור ${v.turn} מתוך ${TURNS}`, X + R + 185, 70, 40, '#fff')
    const ids = Object.keys(v.hud)
    ids.forEach((id, i) => {
      const who = f.who.get(id)!, x = X + ((ids.length - 1) / 2 - i) * 340, y = 712
      const off = v.off?.[id]
      drawChar(g, who, x, y, 80, { look: -Math.PI / 2, squash: who.me && f.since < 0.18 ? 0.3 : 0, mood: v.best === id ? 'wow' : off !== undefined && Math.abs(off) > 900 ? 'sad' : 'happy' })
      mark(g, who, x, y - 86, f.t)
      const text = off === undefined ? (v.pressed[id] ? 'נעצר' : '') : off >= LATE ? 'לא נעצר' : `${(Math.abs(off) / 1000).toFixed(2)} ${off < 0 ? 'מוקדם' : 'מאוחר'}`
      if (text) label(g, text, x, y + 122, 38, v.best === id ? '#FFC928' : '#fff')
    })
  },
}

function face(g: G, x: number, y: number, r: number, a: number, hand: boolean) {
  g.save()
  g.translate(x, y)
  g.strokeStyle = INK; g.lineCap = 'round'; g.lineWidth = r * 0.05
  for (let i = 0; i < 12; i++) { g.beginPath(); g.moveTo(0, -r * 0.92); g.lineTo(0, -r * (i % 3 ? 0.84 : 0.76)); g.stroke(); g.rotate(TAU / 12) }
  g.fillStyle = '#FF4B5C'; g.beginPath(); g.moveTo(0, -r * 0.8); g.lineTo(-r * 0.09, -r); g.lineTo(r * 0.09, -r); g.fill()
  if (hand) {
    g.rotate(a)
    g.lineWidth = r * 0.07; g.beginPath(); g.moveTo(0, r * 0.12); g.lineTo(0, -r * 0.72); g.stroke()
  }
  g.fillStyle = INK; g.beginPath(); g.arc(0, 0, r * 0.08, 0, TAU); g.fill()
  g.restore()
}
