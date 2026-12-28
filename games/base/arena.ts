/** Shared physics for top-down arena games. */
export type Body = { x: number; y: number; vx: number; vy: number; r: number; mass: number }

export function glide(b: Body, dt: number, friction: number) {
  b.x += b.vx * dt
  b.y += b.vy * dt
  const k = Math.exp(-friction * dt)
  b.vx *= k
  b.vy *= k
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
  const order = [...ids].sort(() => rng() - 0.5)
  const turn = ids.length === 2 ? 0 : Math.PI / 4
  return new Map(order.map((id, i) => {
    const a = turn + (i / ids.length) * Math.PI * 2
    return [id, { x: cx + Math.cos(a) * rx, y: cy + Math.sin(a) * ry, a: a + Math.PI }]
  }))
}
