import { ROUND_OPTIONS } from './cup.ts'

export const CHAR_COUNT = 6
export const COLOR_COUNT = 6
export const MAX_PLAYERS = 4
export const NAME_MAX = 12
export const TICK_MS = 1000 / 30

export type Look = { name: string; char: number; color: number }
export type Mode = 'random' | 'pick'
export type Phase = 'lobby' | 'intro' | 'play' | 'over' | 'results' | 'podium'

export type PlayerInfo = Look & { id: string; ready: boolean; on: boolean; gone: boolean; bot: boolean; score: number }

export type RoomInfo = {
  code: string
  phase: Phase
  host: string
  rounds: number
  mode: Mode
  picks: number[]
  players: PlayerInfo[]
  /** 1-based; stays on the last round during tie-breaks. */
  round: number
  game: number
  /** Who plays now. In a tie-break the others watch. */
  active: string[]
  tie: boolean
  introAt: number
  startAt: number
  gained: Record<string, number>
  champs: string[]
}

export type ClientMsg =
  | { t: 'create'; look: Look }
  | { t: 'join'; code: string; look: Look }
  | { t: 'back'; code: string; token: string }
  | { t: 'ready'; on: boolean }
  | { t: 'set'; rounds: number; mode: Mode; picks: number[] }
  | { t: 'bot' } | { t: 'unbot'; id: string }
  | { t: 'start' } | { t: 'again' } | { t: 'leave' }
  /** Press or release. at = synced server time of the touch, v = the moment of the game that was on screen. */
  | { t: 'in'; d: boolean; at: number; v: number }
  | { t: 'ping'; c: number }

export type GameEvent = { k: string; x: number; y: number; p?: string }

export type ServerMsg =
  | { t: 'you'; id: string; token: string; code: string }
  | { t: 'room'; room: RoomInfo }
  | { t: 's'; ts: number; v: unknown; ev: GameEvent[] }
  | { t: 'pong'; c: number; s: number }
  /** lost: the seat no longer exists, forget it. */
  | { t: 'err'; m: string; lost?: boolean }
  | { t: 'moved' }

const int = (v: unknown, lo: number, hi: number): v is number => Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi
const time = (v: unknown): v is number => Number.isFinite(v)
const code = (v: unknown): v is string => typeof v === 'string' && /^\d{4}$/.test(v)

function look(v: any): Look | null {
  if (typeof v?.name !== 'string' || !int(v.char, 0, CHAR_COUNT - 1) || !int(v.color, 0, COLOR_COUNT - 1)) return null
  // \p{C} also removes invisible direction marks that could scramble the Hebrew around the name.
  const name = [...v.name.replace(/\p{C}/gu, '').trim()].slice(0, NAME_MAX).join('') || 'אורח'
  return { name, char: v.char, color: v.color }
}

/** Every message from a phone goes through here. Anything unexpected becomes null. */
export function parse(raw: string): ClientMsg | null {
  let m: any
  try { m = JSON.parse(raw) } catch { return null }
  switch (m?.t) {
    case 'create': { const l = look(m.look); return l && { t: 'create', look: l } }
    case 'join': { const l = look(m.look); return l && code(m.code) ? { t: 'join', code: m.code, look: l } : null }
    case 'back': return code(m.code) && typeof m.token === 'string' && m.token.length === 36 ? { t: 'back', code: m.code, token: m.token } : null
    case 'ready': return typeof m.on === 'boolean' ? { t: 'ready', on: m.on } : null
    case 'set':
      return ROUND_OPTIONS.includes(m.rounds) && (m.mode === 'random' || m.mode === 'pick')
        && Array.isArray(m.picks) && m.picks.length <= 7 && m.picks.every((p: unknown) => int(p, 1, 50))
        ? { t: 'set', rounds: m.rounds, mode: m.mode, picks: m.picks } : null
    case 'unbot': return typeof m.id === 'string' && m.id.length === 8 ? { t: 'unbot', id: m.id } : null
    case 'bot': case 'start': case 'again': case 'leave': return { t: m.t }
    case 'in': return typeof m.d === 'boolean' && time(m.at) && time(m.v) ? { t: 'in', d: m.d, at: m.at, v: m.v } : null
    case 'ping': return time(m.c) ? { t: 'ping', c: m.c } : null
    default: return null
  }
}

/**
 * When did the finger really touch? We trust the phone only inside the window its own connection allows.
 * An impossible time is thrown away and the arrival time is used, so lying never helps.
 */
export function fairTime(at: number, now: number, rtt: number): number {
  const window = Math.min(rtt + 120, 600)
  return at >= now - window && at <= now + 15 ? Math.min(at, now) : now
}
