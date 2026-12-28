import { rankBy, shuffle, type Ranking } from '../shared/cup.ts'
import { block, CHARS, COLORS, drawChar, INK, label, mat, timeLeft } from './art.ts'
import { tapping } from './base/bots.ts'
import { W, type Ctx, type Game, type Sim } from './types.ts'

const COLS = 6, ROWS = 3
const STEP = 0.42
const SHOW = 0.95
const TIME = 50
const CW = 185, CH = 235

type Card = { face: number; owner: string | null; taken: string | null }
type Man = { id: string; at: number; prev: number; movedAt: number; open: number[]; hideAt: number; pairs: number; memory: Map<number, number> }
type View = {
  /** face is sent only while the card is open. Nobody's phone knows the hidden ones. */
  cards: { face: number | null; by: string | null; taken: string | null }[]
  men: { id: string; at: number; wait: boolean }[]
  left: number; hud: Record<string, number>
}

function start(ctx: Ctx): Sim<View> {
  let cards: Card[] = []
  const men: Man[] = ctx.ids.map((id, i) => ({ id, at: Math.floor(i * COLS * ROWS / ctx.ids.length), prev: 0, movedAt: 0, open: [], hideAt: 0, pairs: 0, memory: new Map() }))
  const tap = tapping()
  let clock = 0, left = TIME
  let rank: Ranking | null = null
  const of = (id: string) => men.find(m => m.id === id)!

  function deal() {
    // 36 possible faces: a shape with a color.
    const faces = shuffle(Array.from({ length: 36 }, (_, i) => i), ctx.rng).slice(0, COLS * ROWS / 2)
    cards = shuffle([...faces, ...faces], ctx.rng).map(face => ({ face, owner: null, taken: null }))
    for (const m of men) { m.open = []; m.memory.clear() }
  }
  deal()
  const free = (i: number) => !cards[i].taken && !cards[i].owner

  return {
    press(id, i) {
      const m = of(id)
      if (m.open.length === 2) return
      // If the marker moved while the press was on its way, the card that was marked on the screen counts.
      const k = clock - m.movedAt < i.lag ? m.prev : m.at
      if (!free(k)) return
      cards[k].owner = id
      m.open.push(k)
      ctx.emit('tap', 0, 0, id)
      for (const o of men) if (ctx.rng() < 0.6) o.memory.set(k, cards[k].face)
      if (m.open.length === 2) m.hideAt = clock + SHOW
    },
    release() {},
    step(_dt, t) {
      clock = t
      if (rank) return
      left = Math.max(0, TIME - t)
      for (const m of men) {
        if (m.open.length === 2) {
          const [a, b] = m.open.map(k => cards[k])
          const same = a.face === b.face
          if (same || t >= m.hideAt) {
            if (same) { a.taken = b.taken = m.id; m.pairs++; ctx.emit('eat', pos(m.open[1]).x, pos(m.open[1]).y, m.id) }
            a.owner = b.owner = null
            m.open = []
            m.movedAt = t
          }
        } else if (t - m.movedAt > STEP) {
          m.prev = m.at
          m.movedAt = t
          for (let k = 1; k <= cards.length; k++) { const q = (m.at + k) % cards.length; if (free(q)) { m.at = q; break } }
        }
      }
      if (left > 6 && cards.every(c => c.taken)) deal()
      if (left === 0 || cards.every(c => c.taken)) rank = rankBy(ctx.ids, id => [of(id).pairs])
    },
    view: () => ({
      cards: cards.map(c => ({ face: c.owner || c.taken ? c.face : null, by: c.owner, taken: c.taken })),
      men: men.map(m => ({ id: m.id, at: m.at, wait: m.open.length === 2 })),
      left: Math.ceil(left), hud: Object.fromEntries(men.map(m => [m.id, m.pairs])),
    }),
    bot(id) {
      const m = of(id)
      if (m.open.length === 2 || !free(m.at) || clock - m.movedAt < 0.15) return tap(id, false)
      if (m.open.length === 1) {
        const face = cards[m.open[0]].face
        const known = [...m.memory].some(([k, v]) => v === face && k !== m.open[0] && free(k))
        return tap(id, known ? m.memory.get(m.at) === face : !m.memory.has(m.at) && ctx.rng() < 0.05)
      }
      return tap(id, ctx.rng() < (m.memory.has(m.at) ? 0.01 : 0.05))
    },
    rank: () => rank,
  }
}

const pos = (i: number) => ({ x: W / 2 + ((COLS - 1) / 2 - i % COLS) * (CW + 28), y: 215 + Math.floor(i / COLS) * (CH + 22) })

export const pairs: Game<View> = {
  id: 13, name: 'זוגות', tint: '#B0457E',
  how: 'הסמן עובר לבד בין הקלפים, ולחיצה הופכת. מוצאים הכי הרבה זוגות זהים.',
  icon(g) {
    for (const [x, a] of [[34, -0.12], [66, 0.12]]) { g.save(); g.translate(x, 52); g.rotate(a); block(g, -17, -26, 34, 52, '#fff', INK, 6); drawChar(g, { char: 2, color: 1 }, 0, 0, 13); g.restore() }
  },
  start,
  backdrop(g, box) { mat(g, box, '#5E2247', '#7E3060') },
  draw(g, v, f) {
    v.cards.forEach((c, i) => {
      const { x, y } = pos(i)
      if (c.taken) {
        g.globalAlpha = 0.3; drawChar(g, f.who.get(c.taken)!, x, y, 34); g.globalAlpha = 1
        return
      }
      if (c.face === null) {
        block(g, x - CW / 2, y - CH / 2, CW, CH, '#FFC4DA', '#A62A72')
        g.strokeStyle = '#A62A72'; g.lineWidth = 9; g.beginPath(); g.moveTo(x - 24, y - 24); g.lineTo(x + 24, y + 24); g.moveTo(x + 24, y - 24); g.lineTo(x - 24, y + 24); g.stroke()
      } else {
        block(g, x - CW / 2, y - CH / 2, CW, CH, '#fff', COLORS[f.who.get(c.by!)!.color].dark)
        drawChar(g, { char: c.face % CHARS.length, color: Math.floor(c.face / CHARS.length) }, x, y, 58)
      }
    })
    // Every player has a frame in their color. Mine is thick and carries my name.
    for (const m of [...v.men].sort((a, b) => +(a.id === f.me) - +(b.id === f.me))) {
      const who = f.who.get(m.id)!, c = COLORS[who.color], { x, y } = pos(m.at)
      if (m.wait) continue
      const pad = who.me ? 9 : 2
      g.lineJoin = 'round'
      g.strokeStyle = who.me ? '#fff' : c.dark; g.lineWidth = who.me ? 22 : 12
      g.beginPath(); g.roundRect(x - CW / 2 - pad, y - CH / 2 - pad, CW + pad * 2, CH + pad * 2, 24); g.stroke()
      g.strokeStyle = c.main; g.lineWidth = who.me ? 13 : 7; g.stroke()
      if (who.me) label(g, 'אני', x, y - CH / 2 + 4, 40, '#fff')
    }
    timeLeft(g, v.left)
  },
}
