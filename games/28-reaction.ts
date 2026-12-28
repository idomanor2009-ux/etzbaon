import { rankBy, type Ranking } from '../shared/cup.ts'
import { tapping } from './base/bots.ts'
import { checks, COLORS, denim, drawChar, hoop, label, meMark, sequin, tag, TAU } from './art.ts'
import { W, type Ctx, type Game, type Sim } from './types.ts'

const TURNS = 5
const LEAD = 350        // ms. The sign is sent early and shown by the synced clock, so all phones show it together.
const HUMAN = 90        // faster than this after the sign is a guess, not a reaction
const SLOWEST = 1500
const GRACE = 600       // wait for presses that are still travelling
const REST = 1700
const DECOY_MS = 650
const DECOYS = ['moon', 'heart', 'button'] as const

type Sign = { k: 'star' | (typeof DECOYS)[number]; at: number; until: number }
type Result = { ms: number } | { early: true }
type View = { turn: number; sign: Sign | null; res: Record<string, Result>; best: string | null; hud: Record<string, number> }

function start(ctx: Ctx): Sim<View> {
  const pts: Record<string, number> = Object.fromEntries(ctx.ids.map(id => [id, 0]))
  const total: Record<string, number> = Object.fromEntries(ctx.ids.map(id => [id, 0]))
  let turn = 0
  let signs: Sign[] = []          // stays on the server. A phone gets a sign only LEAD ms before it shows.
  let go = Infinity
  let res: Record<string, Result> = {}
  let best: string | null = null
  let restUntil = 0
  let sent: Sign | null = null
  let rank: Ranking | null = null
  let clock = 0
  let bots: Record<string, number> = {}     // how fast each bot reacts this turn
  const tap = tapping()

  function deal(now: number) {
    turn++
    bots = Object.fromEntries(ctx.ids.map(id => [id, 230 + ctx.rng() * 260]))
    res = {}; best = null; sent = null; signs = []
    let at = now + 1500 + ctx.rng() * 1200
    // The first turn is clean, so everyone learns the sign. After that come up to two fakes.
    const fakes = turn === 1 ? 0 : Math.floor(ctx.rng() * 3)
    for (let i = 0; i < fakes; i++) {
      signs.push({ k: DECOYS[Math.floor(ctx.rng() * DECOYS.length)], at, until: at + DECOY_MS })
      at += DECOY_MS + 500 + ctx.rng() * 700
    }
    go = at + 700 + ctx.rng() * 500
    signs.push({ k: 'star', at: go, until: Infinity })
  }

  function score() {
    const ok = ctx.ids.filter(id => res[id] && 'ms' in res[id])
    const ms = (id: string) => (res[id] as { ms: number }).ms
    const order = rankBy(ok, id => [-ms(id)])
    let below = ctx.ids.length
    for (const group of order) {
      below -= group.length
      for (const id of group) pts[id] += below + 1
    }
    for (const id of ctx.ids) total[id] += ok.includes(id) ? ms(id) : SLOWEST
    best = order[0]?.length === 1 ? order[0][0] : null
    if (best) ctx.emit('point', HOOP.x, HOOP.y, best)
  }

  return {
    press(id, i) {
      if (res[id] || go === Infinity || rank) return
      const ms = Math.round(i.at - go)
      if (ms < HUMAN) { res[id] = { early: true }; ctx.emit('early', 0, 0, id) }
      else if (ms <= SLOWEST) { res[id] = { ms }; ctx.emit('tap', 0, 0, id) }
    },
    release() {},
    step(_dt, _t, now) {
      clock = now
      if (rank) return
      if (go === Infinity) {
        if (now < restUntil) return
        if (turn === TURNS) { rank = rankBy(ctx.ids, id => [pts[id], -total[id]]); return }
        deal(now)
      }
      while (signs[0] && now >= signs[0].at - LEAD) sent = signs.shift()!
      const all = ctx.ids.every(id => res[id])
      // Even if all were too early, the star still appears.
      if (now > go + SLOWEST + GRACE || (all && now > go + 400)) {
        score()
        go = Infinity
        restUntil = now + REST
      }
    },
    view: () => ({ turn: Math.max(1, turn), sign: sent, res, best, hud: pts }),
    bot: id => tap(id, !res[id] && clock >= go + bots[id]),
    rank: () => rank,
  }
}

const HOOP = { x: W / 2, y: 292, r: 225 }

export const reaction: Game<View> = {
  id: 28,
  name: 'תגובה',
  how: 'לוחצים רק כשמופיע הכוכב. לחיצה מוקדמת, או לחיצה על צורה אחרת, פוסלת לאותו תור.',
  tint: '#FF7A3D',
  icon(g) {
    hoop(g, 50, 50, 38, 7)
    sequin(g, 50, 50, 27)
  },
  start,
  backdrop(g, box) { denim(g, box) },
  draw(g, _v, f, v) {
    const sign = v.sign && f.now >= v.sign.at && f.now < (v.sign.until ?? Infinity) ? v.sign : null
    const age = sign ? (f.now - sign.at) / 1000 : 0
    const star = sign?.k === 'star'
    const { x, y, r } = HOOP
    if (star) {
      g.save(); g.translate(x, y); g.rotate(f.t * 0.3)
      g.fillStyle = '#4166C9'
      for (let i = 0; i < 12; i++) { g.rotate(TAU / 12); g.beginPath(); g.moveTo(0, 0); g.lineTo(1300, -130); g.lineTo(1300, 130); g.fill() }
      g.restore()
    }
    checks(g, x, y, r, star ? ['#FFE68A', '#FFD54A'] : undefined)
    hoop(g, x, y, r + 8, 24)
    if (sign) {
      // Full size from the first frame. Growing in would make the sign easier to see on some phones than on others.
      const s = 135 + Math.max(0, 0.15 - age) * 160
      if (sign.k === 'star') sequin(g, x, y, s, 0)
      else decoy(g, sign.k, x, y, 95)
    } else {
      g.fillStyle = '#1D3272'
      for (let i = 0; i < 3; i++) { g.beginPath(); g.arc(x + (i - 1) * 62, y + Math.sin(f.t * 5 + i) * 10, 15, 0, TAU); g.fill() }
    }
    label(g, `תור ${v.turn} מתוך ${TURNS}`, x + r + 170, 70, 40, '#fff')

    const ids = Object.keys(v.hud)
    ids.forEach((id, i) => {
      const who = f.who.get(id)!
      const px = W / 2 + (i - (ids.length - 1) / 2) * -340
      const py = 712
      const res = v.res[id]
      const early = res && 'early' in res
      // My own squash is instant and does not wait for the server.
      const squash = who.me && f.since < 0.18 ? 0.3 : 0
      drawChar(g, who, px, py, 82, { look: -Math.PI / 2, squash, mood: early ? 'sad' : v.best === id ? 'wow' : 'happy' })
      if (who.me) meMark(g, px, py - 84, f.t)
      else tag(g, who, px, py - 102)
      if (res) label(g, early ? 'מוקדם מדי' : `${(res as { ms: number }).ms} אלפיות`, px, py + 120, 40, early ? '#FF9AA2' : v.best === id ? '#FFC928' : '#fff')
    })
  },
}

function decoy(g: CanvasRenderingContext2D, k: string, x: number, y: number, r: number) {
  g.save()
  g.translate(x, y)
  g.lineWidth = 14; g.lineJoin = 'round'
  if (k === 'moon') {
    g.fillStyle = COLORS[4].main; g.strokeStyle = COLORS[4].dark
    g.beginPath(); g.arc(0, 0, r, 0.6, TAU - 0.6); g.arc(r * 0.62, 0, r * 0.62, TAU - 1.15, 1.15, true); g.closePath()
  } else if (k === 'heart') {
    g.fillStyle = COLORS[5].main; g.strokeStyle = COLORS[5].dark
    g.beginPath(); g.moveTo(0, r)
    g.bezierCurveTo(-r * 1.7, -r * 0.1, -r * 0.8, -r * 1.3, 0, -r * 0.45)
    g.bezierCurveTo(r * 0.8, -r * 1.3, r * 1.7, -r * 0.1, 0, r)
  } else {
    g.fillStyle = COLORS[3].main; g.strokeStyle = COLORS[3].dark
    g.beginPath(); g.arc(0, 0, r, 0, TAU)
  }
  g.fill(); g.stroke()
  if (k === 'button') {
    g.fillStyle = COLORS[3].dark
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { g.beginPath(); g.arc(a * r * 0.28, b * r * 0.28, r * 0.13, 0, TAU); g.fill() }
  }
  g.restore()
}
