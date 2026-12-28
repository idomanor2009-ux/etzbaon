import { shuffle } from '../../shared/cup.ts'
/** Shared physics for top-down arena games. */
export type Body = { x: number; y: number; vx: number; vy: number; r: number; mass: number }

export function glide(b: Body, dt: number, friction: number) {
  b.x += b.vx * dt
  b.y += b.vy * dt
  const k = Math.exp(-friction * dt)
  b.vx *= k
  b.vy *= k
}

export type Rect = { x: number; y: number; w: number; h: number }

/** Keeps a round body out of a block. Returns true on contact. */
export function offRect(b: Body, q: Rect, bounce: number): boolean {
  const nx = Math.min(Math.max(b.x, q.x), q.x + q.w), ny = Math.min(Math.max(b.y, q.y), q.y + q.h)
  let dx = b.x - nx, dy = b.y - ny
  let d = Math.hypot(dx, dy)
  if (d >= b.r) return false
  if (d < 1e-6) {
    // The center is inside: leave through the nearest side.
    const sides = [[b.x - q.x, -1, 0], [q.x + q.w - b.x, 1, 0], [b.y - q.y, 0, -1], [q.y + q.h - b.y, 0, 1]]
    const [depth, sx, sy] = sides.sort((a, c) => a[0] - c[0])[0]
    b.x += sx * (depth + b.r); b.y += sy * (depth + b.r)
    dx = sx; dy = sy; d = 1
  } else { b.x = nx + dx / d * b.r; b.y = ny + dy / d * b.r }
  const v = (b.vx * dx + b.vy * dy) / d
  if (v < 0) { b.vx -= (1 + bounce) * v * dx / d; b.vy -= (1 + bounce) * v * dy / d }
  return true
}

/** Keeps a round body inside a frame. Returns true on contact. */
export function inside(b: Body, q: Rect, bounce: number): boolean {
  const x = Math.min(Math.max(b.x, q.x + b.r), q.x + q.w - b.r), y = Math.min(Math.max(b.y, q.y + b.r), q.y + q.h - b.r)
  if (x === b.x && y === b.y) return false
  if (x !== b.x && (x - b.x) * b.vx < 0) b.vx *= -bounce
  if (y !== b.y && (y - b.y) * b.vy < 0) b.vy *= -bounce
  b.x = x; b.y = y
  return true
}

/** The short way from angle b to angle a. */
export const turnTo = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b))

/** Does a straight line of the given half width cross the block? */
export function crosses(x0: number, y0: number, x1: number, y1: number, q: Rect, pad: number): boolean {
  const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 15)
  for (let i = 0; i <= n; i++) {
    const x = x0 + (x1 - x0) * i / n, y = y0 + (y1 - y0) * i / n
    if (x > q.x - pad && x < q.x + q.w + pad && y > q.y - pad && y < q.y + q.h + pad) return true
  }
  return false
}

/** Two round bodies hit each other. Returns how hard (0 = no contact). */
export function bump(a: Body, b: Body, bounce: number): number {
  let dx = b.x - a.x, dy = b.y - a.y
  let d = Math.hypot(dx, dy)
  const overlap = a.r + b.r - d
  if (overlap <= 0) return 0
  if (d < 1e-6) { dx = 1; dy = 0; d = 1 }
  const nx = dx / d, ny = dy / d
  const share = b.mass / (a.mass + b.mass)
  a.x -= nx * overlap * share
  a.y -= ny * overlap * share
  b.x += nx * overlap * (1 - share)
  b.y += ny * overlap * (1 - share)
  const speed = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny
  if (speed <= 0) return 0
  const j = (1 + bounce) * speed / (1 / a.mass + 1 / b.mass)
  a.vx -= nx * j / a.mass
  a.vy -= ny * j / a.mass
  b.vx += nx * j / b.mass
  b.vy += ny * j / b.mass
  return speed
}

/** Evenly spaced starting spots on a circle, with a random turn so no seat is better than another. */
export function ringSpots(ids: string[], cx: number, cy: number, rx: number, ry: number, rng: () => number) {
  const order = shuffle(ids, rng)
  const turn = ids.length === 2 ? 0 : Math.PI / 4
  return new Map(order.map((id, i) => {
    const a = turn + (i / ids.length) * Math.PI * 2
    return [id, { x: cx + Math.cos(a) * rx, y: cy + Math.sin(a) * ry, a: a + Math.PI }]
  }))
}
