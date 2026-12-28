// Everything is drawn with code. The world is a sewing box: felt, thread, buttons and a denim table.
import type { Box, G, Who } from './types.ts'

export const TAU = Math.PI * 2
export const FONT = '"Fredoka Variable", system-ui, sans-serif'

export const COLORS = [
  { name: 'אדום', main: '#FF4B5C', dark: '#A3172F', light: '#FFA3AB' },
  { name: 'צהוב', main: '#FFC928', dark: '#A86A00', light: '#FFEDA6' },
  { name: 'ירוק', main: '#2FCB74', dark: '#0C6B3A', light: '#A5F2C5' },
  { name: 'תכלת', main: '#36B9FF', dark: '#0A5C99', light: '#B5E5FF' },
  { name: 'סגול', main: '#A866FF', dark: '#5520A3', light: '#DCC2FF' },
  { name: 'ורוד', main: '#FF7DC6', dark: '#A62A72', light: '#FFD0EA' },
]
export const INK = '#15235C'

type Look = { char: number; color: number }
export type Mood = 'happy' | 'fierce' | 'sad' | 'wow'
type Opts = { look?: number; squash?: number; mood?: Mood }

/** Six outlines that differ in shape, so nobody depends on color. All fit in a circle of radius r. */
export const CHARS: { name: string; path(g: G, r: number): void; eyeY: number; inside(g: G, r: number): void }[] = [
  {
    name: 'כפתורי', eyeY: 0,
    path(g, r) { g.arc(0, 0, r, 0, TAU) },
    inside(g, r) { g.beginPath(); g.arc(0, 0, r * 0.74, 0, TAU); g.stroke() },
  },
  {
    name: 'טלאי', eyeY: -0.05,
    path(g, r) { g.roundRect(-r * 0.92, -r * 0.92, r * 1.84, r * 1.84, r * 0.26) },
    inside(g, r) { g.setLineDash([r * 0.2, r * 0.14]); g.beginPath(); g.roundRect(-r * 0.7, -r * 0.7, r * 1.4, r * 1.4, r * 0.12); g.stroke() },
  },
  {
    name: 'דגלון', eyeY: 0.24,
    path(g, r) { poly(g, 3, r * 1.42, r * 0.34, -Math.PI / 2, r * 0.24) },
    inside(g, r) { g.setLineDash([r * 0.2, r * 0.14]); g.beginPath(); poly(g, 3, r * 1.02, r * 0.16, -Math.PI / 2, r * 0.27); g.stroke() },
  },
  {
    name: "אצבעונצ'יק", eyeY: 0.05,
    path(g, r) {
      g.moveTo(-r * 0.98, r * 0.92)
      g.quadraticCurveTo(-r * 1.02, r * 0.66, -r * 0.78, r * 0.6)
      g.lineTo(-r * 0.66, -r * 0.42)
      g.bezierCurveTo(-r * 0.6, -r * 1.22, r * 0.6, -r * 1.22, r * 0.66, -r * 0.42)
      g.lineTo(r * 0.78, r * 0.6)
      g.quadraticCurveTo(r * 1.02, r * 0.66, r * 0.98, r * 0.92)
      g.closePath()
    },
    inside(g, r) {
      g.beginPath(); g.moveTo(-r * 0.76, r * 0.62); g.lineTo(r * 0.76, r * 0.62); g.stroke()
      g.fillStyle = g.strokeStyle
      for (const [x, y] of [[0, -0.74], [-0.3, -0.62], [0.3, -0.62]]) { g.beginPath(); g.arc(x * r, y * r, r * 0.06, 0, TAU); g.fill() }
    },
  },
  {
    name: 'פומפון', eyeY: 0,
    path(g, r) {
      for (let i = 0; i <= 96; i++) {
        const a = i / 96 * TAU
        const d = r * (0.94 + 0.13 * Math.cos(a * 12))
        g.lineTo(Math.cos(a) * d, Math.sin(a) * d)
      }
      g.closePath()
    },
    inside(g, r) {
      g.beginPath()
      for (let i = 0; i < 12; i++) { const a = (i + 0.5) / 12 * TAU; g.moveTo(Math.cos(a) * r * 0.62, Math.sin(a) * r * 0.62); g.lineTo(Math.cos(a) * r * 0.76, Math.sin(a) * r * 0.76) }
      g.stroke()
    },
  },
  {
    name: 'סליל', eyeY: 0,
    path(g, r) {
      const k = r * 0.16
      g.moveTo(-r, -r * 0.98 + k)
      g.arcTo(-r, -r * 0.98, r, -r * 0.98, k); g.arcTo(r, -r * 0.98, r, -r * 0.56, k); g.arcTo(r, -r * 0.56, r * 0.7, -r * 0.56, k)
      g.lineTo(r * 0.7, -r * 0.56); g.lineTo(r * 0.7, r * 0.56)
      g.arcTo(r, r * 0.56, r, r * 0.98, k); g.arcTo(r, r * 0.98, -r, r * 0.98, k); g.arcTo(-r, r * 0.98, -r, r * 0.56, k); g.arcTo(-r, r * 0.56, -r * 0.7, r * 0.56, k)
      g.lineTo(-r * 0.7, r * 0.56); g.lineTo(-r * 0.7, -r * 0.56)
      g.arcTo(-r, -r * 0.56, -r, -r * 0.98, k)
      g.closePath()
    },
    inside(g, r) {
      g.beginPath()
      for (const y of [-0.52, 0.42, 0.55]) { g.moveTo(-r * 0.66, r * y); g.lineTo(r * 0.66, r * (y + 0.06)) }
      g.stroke()
    },
  },
]

function poly(g: G, n: number, r: number, round: number, turn: number, dy = 0) {
  const p = Array.from({ length: n }, (_, i) => [Math.cos(turn + i / n * TAU) * r, Math.sin(turn + i / n * TAU) * r + dy])
  g.moveTo((p[n - 1][0] + p[0][0]) / 2, (p[n - 1][1] + p[0][1]) / 2)
  p.forEach((q, i) => { const next = p[(i + 1) % n]; g.arcTo(q[0], q[1], next[0], next[1], round) })
  g.closePath()
}

export function drawChar(g: G, who: Look, x: number, y: number, r: number, o: Opts = {}) {
  const c = COLORS[who.color], shape = CHARS[who.char]
  const look = o.look ?? Math.PI / 2, mood = o.mood ?? 'happy', q = o.squash ?? 0
  g.save()
  g.translate(x, y + r * q * 0.5)
  g.scale(1 + q * 0.5, 1 - q * 0.6)
  g.lineJoin = 'round'; g.lineCap = 'round'

  g.fillStyle = 'rgba(10,15,50,.28)'
  g.beginPath(); g.ellipse(0, r * 1.02, r * 0.85, r * 0.2, 0, 0, TAU); g.fill()

  g.beginPath(); shape.path(g, r)
  g.fillStyle = c.main; g.fill()
  g.save(); g.clip()
  g.fillStyle = 'rgba(255,255,255,.22)'
  g.beginPath(); g.ellipse(-r * 0.25, -r * 0.75, r * 0.9, r * 0.5, -0.3, 0, TAU); g.fill()
  g.restore()
  g.strokeStyle = c.dark; g.globalAlpha = 0.55; g.lineWidth = r * 0.07
  g.save(); shape.inside(g, r); g.restore()
  g.globalAlpha = 1; g.setLineDash([])
  g.lineWidth = r * 0.13
  g.beginPath(); shape.path(g, r); g.stroke()

  const ey = shape.eyeY * r - r * 0.08, ex = r * 0.29, er = r * (mood === 'wow' ? 0.29 : 0.24)
  const lx = Math.cos(look) * er * 0.4, ly = Math.sin(look) * er * 0.4
  for (const s of [-1, 1]) {
    g.fillStyle = '#fff'
    g.beginPath(); g.ellipse(s * ex, ey, er, er * 1.12, 0, 0, TAU); g.fill()
    g.lineWidth = r * 0.05; g.strokeStyle = c.dark; g.stroke()
    g.fillStyle = INK
    g.beginPath(); g.arc(s * ex + lx, ey + ly, er * 0.56, 0, TAU); g.fill()
    g.fillStyle = '#fff'
    g.beginPath(); g.arc(s * ex + lx - er * 0.18, ey + ly - er * 0.22, er * 0.18, 0, TAU); g.fill()
    if (mood === 'fierce' || mood === 'sad') {
      const tilt = mood === 'fierce' ? 1 : -1
      g.strokeStyle = INK; g.lineWidth = r * 0.1
      g.beginPath(); g.moveTo(s * (ex + er), ey - er * (1.15 + tilt * 0.35)); g.lineTo(s * (ex - er), ey - er * (1.15 - tilt * 0.35)); g.stroke()
    }
  }
  const my = ey + r * 0.4
  g.strokeStyle = INK; g.fillStyle = INK; g.lineWidth = r * 0.08
  g.beginPath()
  if (mood === 'wow') { g.ellipse(0, my + r * 0.05, r * 0.13, r * 0.16, 0, 0, TAU); g.fill() }
  else if (mood === 'sad') { g.arc(0, my + r * 0.16, r * 0.16, Math.PI * 1.15, Math.PI * 1.85); g.stroke() }
  else if (mood === 'fierce') { g.moveTo(-r * 0.15, my); g.lineTo(r * 0.15, my); g.stroke() }
  else { g.arc(0, my - r * 0.1, r * 0.17, Math.PI * 0.12, Math.PI * 0.88); g.stroke() }
  g.restore()
}

export function label(g: G, text: string, x: number, y: number, size: number, color: string) {
  g.font = `600 ${size}px ${FONT}`
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.direction = 'rtl'
  g.lineJoin = 'round'
  g.strokeStyle = INK; g.lineWidth = size * 0.26
  g.strokeText(text, x, y)
  g.fillStyle = color
  g.fillText(text, x, y)
}

/** Another player's name. y is the bottom of the text. */
export function tag(g: G, who: Who, x: number, y: number) { label(g, who.name, x, y - 12, 30, COLORS[who.color].light) }

/** Bouncing marker over my own character. y is the top of the character. */
export function meMark(g: G, x: number, y: number, t: number) {
  if (y < 95) {
    // No room above: point at the character from below.
    const b = y + 140 + Math.abs(Math.sin(t * 4)) * 12
    g.fillStyle = '#fff'; g.strokeStyle = INK; g.lineWidth = 8; g.lineJoin = 'round'
    g.beginPath(); g.moveTo(x, b); g.lineTo(x - 24, b + 28); g.lineTo(x + 24, b + 28); g.closePath(); g.stroke(); g.fill()
    return label(g, 'אני', x, b + 54, 40, '#fff')
  }
  const b = y - 22 - Math.abs(Math.sin(t * 4)) * 12
  g.fillStyle = '#fff'; g.strokeStyle = INK; g.lineWidth = 8; g.lineJoin = 'round'
  g.beginPath(); g.moveTo(x, b); g.lineTo(x - 24, b - 28); g.lineTo(x + 24, b - 28); g.closePath(); g.stroke(); g.fill()
  label(g, 'אני', x, b - 52, 40, '#fff')
}

/** A gold star. */
export function sequin(g: G, x: number, y: number, r: number, turn = 0) {
  g.save()
  g.translate(x, y); g.rotate(Math.sin(turn) * 0.25)
  g.lineJoin = 'round'
  g.beginPath()
  for (let i = 0; i < 10; i++) {
    const a = i / 10 * TAU - Math.PI / 2, d = i % 2 ? r * 0.52 : r
    g.lineTo(Math.cos(a) * d, Math.sin(a) * d)
  }
  g.closePath()
  g.strokeStyle = '#A86A00'; g.lineWidth = r * 0.34; g.stroke()
  g.strokeStyle = '#FFC928'; g.lineWidth = r * 0.14; g.stroke()
  g.fillStyle = '#FFC928'; g.fill()
  g.fillStyle = '#FFF3BF'
  g.beginPath(); g.arc(-r * 0.2, -r * 0.24, r * 0.15, 0, TAU); g.fill()
  g.restore()
}

export function denim(g: G, b: Box) {
  g.fillStyle = '#2C4A9E'
  g.fillRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0)
  g.strokeStyle = 'rgba(255,255,255,.055)'; g.lineWidth = 3
  const h = b.y1 - b.y0
  g.beginPath()
  for (let x = b.x0 - h; x < b.x1; x += 11) { g.moveTo(x, b.y1); g.lineTo(x + h, b.y0) }
  g.stroke()
  // Jeans topstitching.
  g.strokeStyle = '#FFB22E'; g.lineWidth = 6; g.lineCap = 'round'; g.setLineDash([24, 16])
  for (const y of [b.y0 + 20, b.y0 + 38, b.y1 - 38, b.y1 - 20]) { g.beginPath(); g.moveTo(b.x0, y); g.lineTo(b.x1, y); g.stroke() }
  g.setLineDash([])
}

export function softDots(g: G, b: Box, base: string, dot: string) {
  g.fillStyle = base
  g.fillRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0)
  g.fillStyle = dot
  for (let x = b.x0; x < b.x1 + 40; x += 60) for (let y = b.y0; y < b.y1 + 40; y += 60) { g.beginPath(); g.arc(x, y, 9, 0, TAU); g.fill() }
}

/** Gingham cloth cut to a circle. */
export function checks(g: G, x: number, y: number, r: number, colors = ['#E4FAF7', '#BDEBE5']) {
  if (r <= 0) return
  g.save()
  g.beginPath(); g.arc(x, y, r, 0, TAU); g.clip()
  g.fillStyle = colors[0]; g.fillRect(x - r, y - r, r * 2, r * 2)
  g.fillStyle = colors[1]; g.globalAlpha = 0.6
  const s = 54
  for (let i = -Math.ceil(r / s / 2); i <= r / s / 2; i++) {
    g.fillRect(x + i * s * 2 - s / 2, y - r, s, r * 2)
    g.fillRect(x - r, y + i * s * 2 - s / 2, r * 2, s)
  }
  g.restore()
}

/** Wooden embroidery hoop with its brass screw. */
export function hoop(g: G, x: number, y: number, r: number, w: number) {
  g.fillStyle = '#C98A3C'; g.strokeStyle = '#7A4A14'; g.lineWidth = w * 0.22
  g.beginPath(); g.roundRect(x - w * 0.9, y - r - w * 1.2, w * 1.8, w * 1.2, w * 0.3); g.fill(); g.stroke()
  for (const [c, k] of [['#7A4A14', 1.35], ['#E9B463', 1], ['#F7D394', 0.3]] as const) {
    g.strokeStyle = c; g.lineWidth = w * k
    g.beginPath(); g.arc(x, y, r, 0, TAU); g.stroke()
  }
}

/** The prize: a golden thimble turned upside down with two thread handles. Fits in 100x100. */
export function trophy(g: G) {
  g.lineJoin = 'round'; g.lineCap = 'round'
  for (const [c, w] of [['#A3172F', 9], ['#FF4B5C', 5]] as const) {
    g.strokeStyle = c; g.lineWidth = w
    for (const s of [-1, 1]) { g.beginPath(); g.moveTo(50 + s * 25, 24); g.bezierCurveTo(50 + s * 52, 20, 50 + s * 46, 56, 50 + s * 19, 52); g.stroke() }
  }
  g.fillStyle = '#7A4A14'; g.beginPath(); g.roundRect(30, 84, 40, 12, 4); g.fill()
  g.fillStyle = '#A86A00'; g.fillRect(45, 70, 10, 16)
  g.fillStyle = '#FFC928'; g.strokeStyle = '#A86A00'; g.lineWidth = 4
  g.beginPath(); g.moveTo(24, 14); g.lineTo(31, 52); g.bezierCurveTo(34, 82, 66, 82, 69, 52); g.lineTo(76, 14); g.closePath(); g.fill(); g.stroke()
  g.beginPath(); g.roundRect(19, 8, 62, 12, 6); g.fill(); g.stroke()
  g.fillStyle = '#D99A0B'
  for (let row = 0; row < 4; row++) for (let i = 0; i < 5 - (row > 2 ? 2 : 0); i++) {
    const n = 5 - (row > 2 ? 2 : 0)
    g.beginPath(); g.arc(50 + (i - (n - 1) / 2) * 8.4, 30 + row * 10, 1.9, 0, TAU); g.fill()
  }
  g.fillStyle = 'rgba(255,255,255,.6)'; g.beginPath(); g.roundRect(32, 25, 4, 26, 2); g.fill()
}

/** A felt mat with a stitched edge, over a darker table. */
export function mat(g: G, b: Box, table: string, cloth: string, x = 0, y = 0, w = 1600, h = 900) {
  softDots(g, b, table, cloth)
  g.fillStyle = cloth
  g.beginPath(); g.roundRect(x, y, w, h, 50); g.fill()
  g.strokeStyle = '#FFC928'; g.lineWidth = 7; g.setLineDash([26, 18]); g.lineCap = 'round'
  g.beginPath(); g.roundRect(x + 12, y + 12, w - 24, h - 24, 40); g.stroke()
  g.setLineDash([])
}

/** A stitched felt block: walls, platforms, cards. */
export function block(g: G, x: number, y: number, w: number, h: number, main: string, dark: string, round = 18) {
  g.lineJoin = 'round'; g.lineCap = 'round'
  g.fillStyle = main; g.strokeStyle = dark; g.lineWidth = 8
  g.beginPath(); g.roundRect(x, y, w, h, round); g.fill(); g.stroke()
  if (w < 50 || h < 50) return
  g.lineWidth = 4; g.globalAlpha = 0.5; g.setLineDash([14, 11])
  g.beginPath(); g.roundRect(x + 14, y + 14, w - 28, h - 28, Math.max(4, round - 8)); g.stroke()
  g.setLineDash([]); g.globalAlpha = 1
}

/** Seconds left. Turns red at the end. */
export function timeLeft(g: G, left: number, y = 48) { label(g, String(left), 800, y, left <= 5 ? 64 : 48, left <= 5 ? '#FFA3AB' : '#fff') }

/** Where a round thing points. Starts outside the body. */
export function pointer(g: G, x: number, y: number, a: number, from: number, len: number, color: string) {
  g.save()
  g.translate(x, y); g.rotate(a)
  g.lineJoin = 'round'; g.lineWidth = 12; g.strokeStyle = INK; g.fillStyle = color
  g.beginPath()
  g.moveTo(len, 0); g.lineTo(len - 34, -26); g.lineTo(len - 34, -10); g.lineTo(from, -10)
  g.lineTo(from, 10); g.lineTo(len - 34, 10); g.lineTo(len - 34, 26)
  g.closePath(); g.stroke(); g.fill()
  g.restore()
}

/** Name, or the marker for my own character. top is the top of the body. */
export function mark(g: G, who: Who, x: number, top: number, t: number) {
  if (who.me) meMark(g, x, top, t)
  else tag(g, who, x, top - 14)
}

/** A toy car seen from above, with its driver. */
export function car(g: G, who: { char: number; color: number }, x: number, y: number, a: number, r: number, mood?: Mood) {
  const c = COLORS[who.color]
  g.save()
  g.translate(x, y); g.rotate(a)
  g.lineJoin = 'round'
  g.fillStyle = INK
  for (const [i, j] of [[-0.8, -0.78], [0.72, -0.78], [-0.8, 0.78], [0.72, 0.78]]) { g.beginPath(); g.roundRect((i - 0.28) * r, (j - 0.16) * r, r * 0.56, r * 0.32, r * 0.1); g.fill() }
  g.fillStyle = c.main; g.strokeStyle = c.dark; g.lineWidth = r * 0.12
  g.beginPath(); g.roundRect(-r * 1.25, -r * 0.68, r * 2.5, r * 1.36, r * 0.45); g.fill(); g.stroke()
  g.fillStyle = '#fff'
  g.beginPath(); g.roundRect(r * 0.85, -r * 0.5, r * 0.24, r, r * 0.1); g.fill()
  g.restore()
  drawChar(g, who, x - Math.cos(a) * r * 0.15, y - Math.sin(a) * r * 0.15, r * 0.62, { look: a, mood })
}
