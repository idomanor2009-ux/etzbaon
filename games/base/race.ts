import { rankBy, type Ranking } from '../../shared/cup.ts'
import { drawChar, INK, label } from '../art.ts'
import { W, type Frame, type G } from '../types.ts'

/** Shared by the long races. Every phone has its own camera that follows its own player. */
export type Racer = { id: string; x: number; doneAt: number }

/** Ends when everyone arrived, a few seconds after the winner, or at the time limit. */
export function raceRank(all: Racer[], t: number, limit: number): Ranking | null {
  const first = Math.min(...all.map(r => r.doneAt))
  if (t < limit && t < first + 6 && all.some(r => r.doneAt === Infinity)) return null
  return rankBy(all.map(r => r.id), id => { const r = all.find(q => q.id === id)!; return [-r.doneAt, r.doneAt < Infinity ? 0 : r.x] })
}

/** 1 for the leader. */
export const places = (all: Racer[]) =>
  Object.fromEntries(all.map(r => [r.id, 1 + all.filter(q => q.doneAt < r.doneAt || (q.doneAt === r.doneAt && q.x > r.x + 1)).length]))

/** Whoever the camera follows: me, or the leader when I only watch. */
export const focus = <T extends { id: string; x: number }>(all: T[], me: string) => all.find(r => r.id === me) ?? all.reduce((a, b) => (b.x > a.x ? b : a))

export function progress(g: G, all: { id: string; x: number }[], f: Frame, length: number) {
  const x0 = 260, x1 = W - 260, y = 46
  g.lineCap = 'round'
  g.strokeStyle = INK; g.lineWidth = 22; g.beginPath(); g.moveTo(x0, y); g.lineTo(x1, y); g.stroke()
  g.strokeStyle = '#fff'; g.lineWidth = 5; g.setLineDash([16, 14]); g.beginPath(); g.moveTo(x0, y); g.lineTo(x1, y); g.stroke(); g.setLineDash([])
  label(g, 'סוף', x1 + 60, y, 30, '#FFC928')
  for (const r of [...all].sort((a, b) => +(a.id === f.me) - +(b.id === f.me)))
    drawChar(g, f.who.get(r.id)!, x0 + (x1 - x0) * Math.min(1, r.x / length), y, r.id === f.me ? 28 : 20, { look: 0 })
}

export function finishLine(g: G, x: number, y0: number, y1: number) {
  const s = 35
  for (let i = 0; i < 3; i++) for (let y = y0; y < y1; y += s) {
    g.fillStyle = (i + Math.round((y - y0) / s)) % 2 ? INK : '#fff'
    g.fillRect(x + i * s, y, s, Math.min(s, y1 - y))
  }
}
