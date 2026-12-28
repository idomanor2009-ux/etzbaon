import type { Ranking } from '../shared/cup.ts'

/** Every game draws in the same 1600x900 world, whatever the phone. */
export const W = 1600
export const H = 900

/** at: server time of the touch (ms). lag: how old the picture was that the player reacted to (seconds). */
export type Input = { at: number; lag: number }

export type Ctx = {
  ids: string[]
  rng: () => number
  /** Tells the phones to play a sound and an effect. */
  emit(k: string, x: number, y: number, p?: string): void
}

/**
 * The running game, on the server only.
 * view() is what one player's phone receives. The phone smooths the fields x, y, r, z (numbers), a (angle)
 * and pts (flat x,y list) between updates; every other field jumps. Changing `cut` stops the smoothing once.
 */
export type Sim<V = unknown> = {
  press(id: string, i: Input): void
  release(id: string, i: Input): void
  /** t: seconds since the start. now: server time in ms. */
  step(dt: number, t: number, now: number): void
  view(id: string): V
  /** Should this player's finger be down right now? Plays for bots and for players who lost their connection. */
  bot(id: string): boolean
  /** null while playing. */
  rank(): Ranking | null
}

export type Who = { id: string; name: string; char: number; color: number; me: boolean }

export type Frame = {
  me: string
  who: Map<string, Who>
  /** Server time now, for things that must appear on all phones at the same instant. */
  now: number
  /** Seconds, for idle animation. */
  t: number
  /** My finger is down, and seconds since it last went down. Lets my own character react with no delay. */
  down: boolean
  since: number
  /** The picture that was on my screen when my finger went down. */
  pressed: any
}

export type G = CanvasRenderingContext2D
export type Box = { x0: number; y0: number; x1: number; y1: number }

export type Game<V = any> = {
  id: number
  name: string
  how: string
  tint: string
  /** 100x100 picture. */
  icon(g: G): void
  start(ctx: Ctx): Sim<V>
  /** Drawn once and reused. box is the visible part of the world, wider than 1600x900 on most phones. */
  backdrop(g: G, box: Box): void
  /** v is smoothed, last is the newest update as it arrived. */
  draw(g: G, v: V, f: Frame, last: V): void
}
