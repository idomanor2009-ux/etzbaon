import type { GameEvent, RoomInfo } from '../shared/protocol.ts'
import { TICK_MS } from '../shared/protocol.ts'
import { gameById } from '../games/index.ts'
import { COLORS, label, TAU } from '../games/art.ts'
import { H, W, type Frame, type G } from '../games/types.ts'
import { send, serverNow } from './net.ts'
import { buzz, play, unlock } from './sound.ts'

/** The arena: receives updates, smooths them, draws them, and turns touches into press and release. */
type Snap = { ts: number; v: any; ev: GameEvent[]; heard?: boolean }
type Bit = { x: number; y: number; vx: number; vy: number; age: number; life: number; size: number; color: string }

const canvas = document.querySelector<HTMLCanvasElement>('#arena')!
const g = canvas.getContext('2d', { alpha: false })!
let room: RoomInfo | null = null
let me = ''
let snaps: Snap[] = []
let bits: Bit[] = []
let running = false
let down = false
let downAt = -1e9
let seen = 0                  // the moment of the game now on screen
let late = 60, delay = 100    // how far behind the server we draw, learned from this phone's connection
let scale = 1, ox = 0, oy = 0
let back: HTMLCanvasElement | null = null
let backFor = ''
let lastFrame = 0
let shown: any = null        // the picture now on screen, and the one I pressed on
let pressed: any = null
let heatAt = 0
let heat = 1

export function setRoom(r: RoomInfo | null, id: string) {
  if (r?.introAt !== room?.introAt) { snaps = []; bits = [] }
  room = r
  me = id
  const on = !!r && ['intro', 'play', 'over'].includes(r.phase)
  if (on && !running) { running = true; lastFrame = performance.now(); requestAnimationFrame(frame) }
  if (!on) lift()
  running = on
}

export function onSnap(s: Snap) {
  snaps.push(s)
  if (room?.phase !== 'play') return
  // Slow connections draw a little further in the past, so that movement stays smooth.
  late = Math.max(serverNow() - s.ts, late - 0.5)
  delay += (Math.min(late + TICK_MS + 4, 500) - delay) * 0.06
}

const SMOOTH = new Set(['x', 'y', 'r', 'z'])
function mix(a: any, b: any, k: number, key = ''): any {
  if (typeof b === 'number') {
    if (typeof a !== 'number') return b
    if (SMOOTH.has(key)) return a + (b - a) * k
    if (key === 'a') return a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k
    return b
  }
  if (!b || typeof b !== 'object' || !a || typeof a !== 'object') return b
  if (Array.isArray(b)) {
    if (key === 'pts') return b.map((v, i) => (i < a.length ? a[i] + (v - a[i]) * k : v))
    return b.map((v, i) => mix(v?.id === undefined ? a[i] : a.find((q: any) => q.id === v.id), v, k))
  }
  const o: any = {}
  for (const n in b) o[n] = mix(a[n], b[n], k, n)
  return o
}

function resize() {
  // Two pixels per point is sharp enough, and more would slow down mid-range phones.
  const dpr = Math.min(devicePixelRatio || 1, 2)
  const w = Math.round(innerWidth * dpr), h = Math.round(innerHeight * dpr)
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h }
  // Room for the faces at both sides, so they never cover the arena.
  const side = parseFloat(getComputedStyle(document.documentElement).fontSize) * 3.8 * dpr
  scale = Math.min((w - side * 2) / W, h / H)
  ox = (w - W * scale) / 2
  oy = (h - H * scale) / 2
}
addEventListener('resize', resize)
resize()

function frame(at: number) {
  if (!running || !room) return
  requestAnimationFrame(frame)
  const dt = Math.min(0.05, (at - lastFrame) / 1000)
  lastFrame = at
  const game = gameById(room.game)
  if (!snaps.length) return

  const now = serverNow()
  seen = now - delay
  while (snaps.length > 1 && snaps[1].ts <= seen) { hear(snaps[0]); snaps.shift() }
  const [a, b] = snaps
  if (seen >= a.ts) hear(a)
  const v = b && a.v.cut === b.v.cut ? mix(a.v, b.v, Math.min(1, Math.max(0, (seen - a.ts) / (b.ts - a.ts)))) : a.v

  shown = v
  if (v.heat !== heat) { heat = v.heat; heatAt = at }

  const key = `${room.game} ${canvas.width} ${canvas.height}`
  if (backFor !== key) {
    back = document.createElement('canvas')
    back.width = canvas.width; back.height = canvas.height
    const bg = back.getContext('2d')!
    bg.setTransform(scale, 0, 0, scale, ox, oy)
    game.backdrop(bg, { x0: -ox / scale, y0: -oy / scale, x1: W + ox / scale, y1: H + oy / scale })
    backFor = key
  }
  g.setTransform(1, 0, 0, 1, 0, 0)
  g.drawImage(back!, 0, 0)
  g.setTransform(scale, 0, 0, scale, ox, oy)

  const f: Frame = {
    me, now, t: at / 1000, down, pressed, since: (performance.now() - downAt) / 1000,
    who: new Map(room.players.map(p => [p.id, { id: p.id, name: p.name, char: p.char, color: p.color, me: p.id === me }])),
  }
  game.draw(g, v, f, snaps.at(-1)!.v)
  drawBits(g, dt)
  if (v.won || (v.heat > 1 && at - heatAt < 1500)) banner(v, f)
  hud(v)
}

function banner(v: any, f: Frame) {
  if (v.won) {
    const who = v.won.length === 1 ? f.who.get(v.won[0]) : null
    label(g, !who ? 'תיקו' : who.me ? 'המקצה שלך' : `המקצה הולך ל־${who.name}`, W / 2, 130, 72, who ? COLORS[who.color].light : '#fff')
  } else label(g, `מקצה ${v.heat}`, W / 2, H / 2, 110, '#FFC928')
}

const hudEl = document.querySelector<HTMLElement>('#hud')!
let hudText = ''
/** The numbers beside the players' faces. The faces themselves are built by the screens. */
function hud(v: any) {
  const text = JSON.stringify([v.hud, v.pts])
  if (text === hudText && hudEl.dataset.done) return
  hudText = text
  hudEl.dataset.done = '1'
  for (const el of hudEl.querySelectorAll<HTMLElement>('[data-id]')) {
    const id = el.dataset.id!
    el.querySelector('b')!.textContent = String(v.hud?.[id] ?? v.pts?.[id] ?? '')
  }
}

function hear(s: Snap) {
  if (s.heard) return
  s.heard = true
  for (const e of s.ev) {
    play(e.k)
    if (e.p === me && (e.k === 'out' || e.k === 'early')) buzz(120)
    else if (e.p === me && e.k === 'eat') buzz(15)
    if (!e.x && !e.y) continue
    const p = room?.players.find(q => q.id === e.p)
    const n = e.k === 'out' ? 34 : e.k === 'dash' ? 8 : 14
    const speed = e.k === 'out' ? 620 : 380
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, q = speed * (0.3 + Math.random() * 0.7)
      const color = p && e.k !== 'eat' ? COLORS[p.color][i % 3 ? 'main' : 'light'] : i % 3 ? '#FFC928' : '#fff'
      bits.push({ x: e.x, y: e.y, vx: Math.cos(a) * q, vy: Math.sin(a) * q, age: 0, life: 0.35 + Math.random() * 0.4, size: 7 + Math.random() * 11, color })
    }
  }
}

function drawBits(g: G, dt: number) {
  bits = bits.filter(b => (b.age += dt) < b.life)
  for (const b of bits) {
    b.x += b.vx * dt; b.y += b.vy * dt
    b.vx *= 1 - 3 * dt; b.vy *= 1 - 3 * dt
    g.fillStyle = b.color
    g.beginPath(); g.arc(b.x, b.y, b.size * (1 - b.age / b.life), 0, TAU); g.fill()
  }
}

// ---- the whole screen is one button ----

const ripple = document.querySelector<HTMLElement>('#ripple')!
const touches = new Set<number>()
/** The browser's own touch time is the most exact one, unless this browser counts from another starting point. */
const touchTime = (t: number) => { const now = performance.now(); return t <= now && now - t < 200 ? t : now }

function hitDown(at: number) {
  if (down || !room || !room.active.includes(me)) return
  down = true
  downAt = performance.now()
  pressed = shown
  if (room.phase !== 'play') return
  send({ t: 'in', d: true, at: serverNow(touchTime(at)), v: seen })
  play('press')
  buzz(12)
}
function lift(at = performance.now()) {
  if (!down) return
  down = false
  if (room?.phase === 'play') send({ t: 'in', d: false, at: serverNow(touchTime(at)), v: seen })
}

canvas.addEventListener('pointerdown', e => {
  unlock()
  touches.add(e.pointerId)
  ripple.style.translate = `${e.clientX}px ${e.clientY}px`
  ripple.getAnimations().forEach(a => a.cancel())
  ripple.animate([{ opacity: 0.7, scale: 0.2 }, { opacity: 0, scale: 1.4 }], { duration: 320, easing: 'ease-out' })
  hitDown(e.timeStamp)
})
for (const type of ['pointerup', 'pointercancel'] as const) addEventListener(type, e => {
  touches.delete(e.pointerId)
  if (!touches.size) lift(e.timeStamp)
})
addEventListener('blur', () => { touches.clear(); lift() })
addEventListener('keydown', e => { if (e.code === 'Space' && running && !e.repeat) { e.preventDefault(); unlock(); hitDown(e.timeStamp) } })
addEventListener('keyup', e => { if (e.code === 'Space') lift(e.timeStamp) })
