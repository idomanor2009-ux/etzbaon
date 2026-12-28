import { rankBy, shuffle, type Ranking } from '../shared/cup.ts'
import { COLORS, drawChar, INK, label, mark, softDots, TAU } from './art.ts'
import { tapping } from './base/bots.ts'
import { W, type Ctx, type G, type Game, type Sim } from './types.ts'

const TEETH = 9
const STEP = 0.3
const THINK = 3.2         // then the marked tooth is pressed anyway
const PUSH = 0.55
const BITE = 1.9
const ENOUGH = 27         // the first bite after this many seconds ends the game
const LIMIT = 52

type View = {
  teeth: (string | null)[]
  turn: string
  mark: number
  /** Seconds left to choose. */
  left: number
  bitten: string | null
  hud: Record<string, string>
}

function start(ctx: Ctx): Sim<View> {
  const order = shuffle(ctx.ids, ctx.rng)
  const bites: Record<string, number> = Object.fromEntries(ctx.ids.map(id => [id, 0]))
  const safe: Record<string, number> = Object.fromEntries(ctx.ids.map(id => [id, 0]))
  const tap = tapping()
  let teeth: (string | null)[] = []
  let bad = 0                         // stays on the server
  let turn = 0, from = 0, sweep = 0, plan = 0, clock = 0
  let bitten: string | null = null
  let nextAt = 0
  let rank: Ranking | null = null
  const reset = () => { teeth = Array(TEETH).fill(null); bad = Math.floor(ctx.rng() * TEETH) }
  reset()
  const free = () => teeth.flatMap((o, i) => (o ? [] : [i]))
  /** The marker goes back and forth over the teeth that are still up. */
  const marked = (t: number) => {
    const list = free(), n = list.length
    if (n === 1) return list[0]
    const k = Math.floor((Math.max(0, t - from) + sweep) / STEP) % (2 * n - 2)
    return list[k < n ? k : 2 * n - 2 - k]
  }
  const begin = (t: number) => { from = t; sweep = ctx.rng() * 9; plan = t + 0.5 + ctx.rng() * 1.8 }
  begin(0)

  function pick(id: string, t: number) {
    const i = marked(t)
    teeth[i] = id
    if (i === bad) {
      bitten = id
      bites[id]++
      nextAt = clock + BITE
      ctx.emit('out', W / 2, 420, id)
    } else {
      safe[id]++
      nextAt = clock + PUSH
      ctx.emit('tap', 0, 0, id)
    }
  }

  return {
    press(id, i) { if (id === order[turn] && !nextAt && clock > from + 0.15) pick(id, clock - i.lag) },
    release() {},
    step(_dt, t) {
      clock = t
      if (rank) return
      if (nextAt) {
        if (t < nextAt) return
        nextAt = 0
        if (bitten) {
          bitten = null
          reset()
          if (t > ENOUGH) { rank = rankBy(ctx.ids, id => [-bites[id], safe[id]]); return }
        }
        turn = (turn + 1) % order.length
        begin(t)
      } else if (t > from + THINK) pick(order[turn], t)
      if (t > LIMIT) rank = rankBy(ctx.ids, id => [-bites[id], safe[id]])
    },
    view: () => ({
      teeth, turn: order[turn], mark: nextAt ? -1 : marked(clock), left: Math.max(0, +(1 - (clock - from) / THINK).toFixed(2)), bitten,
      hud: Object.fromEntries(ctx.ids.map(id => [id, `${bites[id]}✕`])),
    }),
    bot: id => tap(id, id === order[turn] && !nextAt && clock > plan),
    rank: () => rank,
  }
}

const toothAt = (i: number) => { const u = (i - (TEETH - 1) / 2) / ((TEETH - 1) / 2); return { x: W / 2 - u * 470, y: 540 - (1 - u * u) * -70 } }

export const croc: Game<View> = {
  id: 19, name: 'שיני התנין', tint: '#3E8E41',
  how: 'כל אחד בתורו לוחץ על שן. שן אחת נושכת, ומי שננשך הכי פחות מנצח.',
  icon(g) { g.save(); g.scale(0.0625, 0.0625); g.translate(0, 330); head(g, false, 0); for (let i = 0; i < TEETH; i++) tooth(g, i, null, false); g.restore() },
  start,
  backdrop(g, box) { softDots(g, box, '#1F6E8C', '#247A9A') },
  draw(g, v, f) {
    head(g, !!v.bitten, f.t)
    if (!v.bitten) v.teeth.forEach((o, i) => tooth(g, i, o ? COLORS[f.who.get(o)!.color].main : null, i === v.mark))
    const mine = v.turn === f.me, who = f.who.get(v.turn)!
    if (v.bitten) {
      const b = f.who.get(v.bitten)!
      drawChar(g, b, W / 2, 500, 70, { mood: 'sad' })
      label(g, b.me ? 'ננשכת!' : `${b.name}: נשיכה!`, W / 2, 70, 66, '#FFA3AB')
    } else {
      label(g, mine ? 'התור שלך, לחיצה בוחרת שן' : `התור של ${who.name}`, W / 2, 56, mine ? 58 : 46, mine ? '#FFC928' : COLORS[who.color].light)
      g.fillStyle = INK; g.beginPath(); g.roundRect(W / 2 - 180, 100, 360, 22, 11); g.fill()
      g.fillStyle = v.left < 0.3 ? '#FF4B5C' : '#FFC928'; g.beginPath(); g.roundRect(W / 2 - 176, 104, 352 * v.left, 14, 7); g.fill()
    }
    const ids = Object.keys(v.hud)
    ids.forEach((id, i) => {
      const p = f.who.get(id)!, x = W / 2 + ((ids.length - 1) / 2 - i) * 300, on = id === v.turn && !v.bitten
      if (id === v.bitten) return
      drawChar(g, p, x, 835 - (on ? Math.abs(Math.sin(f.t * 5)) * 14 : 0), on ? 54 : 42, { look: -Math.PI / 2, mood: on ? 'wow' : 'happy' })
      mark(g, p, x, 835 - (on ? 60 : 44), f.t)
    })
  },
}

function tooth(g: G, i: number, pressed: string | null, on: boolean) {
  const { x, y } = toothAt(i)
  g.fillStyle = pressed ?? '#fff'; g.strokeStyle = on ? '#FFC928' : INK; g.lineWidth = on ? 14 : 8; g.lineJoin = 'round'
  const h = pressed ? 22 : on ? 96 : 80
  g.beginPath(); g.moveTo(x - 38, y); g.quadraticCurveTo(x - 32, y - h, x, y - h); g.quadraticCurveTo(x + 32, y - h, x + 38, y); g.closePath(); g.stroke(); g.fill()
}

function head(g: G, shut: boolean, t: number) {
  g.lineJoin = 'round'
  const up = shut ? 190 : 0
  // Lower jaw, tongue, then the upper jaw with the eyes.
  g.fillStyle = '#7A1C36'; g.strokeStyle = '#174D22'; g.lineWidth = 14
  g.beginPath(); g.ellipse(W / 2, 480, 540, 205, 0, 0, TAU); g.fill()
  g.fillStyle = '#FF7DC6'; g.beginPath(); g.ellipse(W / 2, 520, 250, 80, 0, 0, TAU); g.fill()
  g.fillStyle = '#58B95C'
  g.beginPath(); g.moveTo(W / 2 - 570, 520); g.quadraticCurveTo(W / 2, 720, W / 2 + 570, 520); g.quadraticCurveTo(W / 2 + 480, 770, W / 2, 775); g.quadraticCurveTo(W / 2 - 480, 770, W / 2 - 570, 520); g.fill(); g.stroke()
  g.beginPath(); g.moveTo(W / 2 - 570, 400 + up); g.quadraticCurveTo(W / 2 - 520, 190 + up, W / 2, 185 + up); g.quadraticCurveTo(W / 2 + 520, 190 + up, W / 2 + 570, 400 + up); g.quadraticCurveTo(W / 2, 300 + up, W / 2 - 570, 400 + up); g.fill(); g.stroke()
  for (const s of [-1, 1]) {
    g.fillStyle = '#58B95C'; g.beginPath(); g.arc(W / 2 + s * 330, 205 + up, 74, 0, TAU); g.fill(); g.stroke()
    g.fillStyle = '#fff'; g.beginPath(); g.arc(W / 2 + s * 330, 205 + up, 48, 0, TAU); g.fill()
    g.fillStyle = INK; g.beginPath(); g.arc(W / 2 + s * 330 + Math.sin(t * 1.3) * 14, 215 + up, 24, 0, TAU); g.fill()
    g.fillStyle = '#174D22'; g.beginPath(); g.ellipse(W / 2 + s * 60, 240 + up, 15, 10, 0, 0, TAU); g.fill()
  }
}
