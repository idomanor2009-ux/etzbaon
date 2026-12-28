import { randomUUID } from 'node:crypto'
import { drawGames, pointsFor, validPicks, type Ranking } from '../shared/cup.ts'
import {
  CHAR_COUNT, COLOR_COUNT, MAX_PLAYERS, TICK_MS, fairTime,
  type ClientMsg, type GameEvent, type Look, type Mode, type Phase, type PlayerInfo, type RoomInfo, type ServerMsg,
} from '../shared/protocol.ts'
import { READY_IDS, gameById } from '../games/index.ts'
import type { Sim } from '../games/types.ts'

export const INTRO_RANDOM_MS = 8000
export const INTRO_PICK_MS = 6500
const OVER_MS = 1600
const RESULTS_MS = 6500
const BACK_MS = 30_000          // time to come back during a cup
const LOBBY_BACK_MS = 300_000   // in the lobby people leave to WhatsApp to share the link, so wait longer
const HOST_AWAY_MS = 10_000
const GAME_CAP_MS = 80_000      // a stuck game must never trap the room
const MAX_TIE_BREAKS = 3
const BOT_NAMES = ['בוט זוזו', 'בוט קיקי', 'בוט מומו', 'בוט לולו']

export type Send = (raw: string) => void
export type Player = PlayerInfo & { token: string; send: Send | null; offAt: number; rtt: number; down: boolean }

export class Room {
  code: string
  rng: () => number
  phase: Phase = 'lobby'
  players: Player[] = []
  host = ''
  rounds = 3
  mode: Mode = 'random'
  picks: number[] = []

  private plan: number[] = []
  private round = 0
  private game = 0
  private active: string[] = []
  private tieBreaks = 0
  private introAt = 0
  private startAt = 0
  private until = 0
  private gained: Record<string, number> = {}
  private champs: string[] = []
  private sim: Sim | null = null
  private simAt = 0
  private events: GameEvent[] = []

  constructor(code: string, rng: () => number = Math.random) {
    this.code = code
    this.rng = rng
  }

  // ---- people ----

  /** Returns the new player, or a sentence that explains why not. The caller tells the phone who it is, and then calls sync(). */
  join(look: Look, send: Send, now: number): Player | string {
    if (this.phase !== 'lobby') return 'הגביע בחדר הזה כבר התחיל. אפשר להצטרף כשהוא ייגמר.'
    // A friend is always better than a bot.
    if (this.players.length >= MAX_PLAYERS) this.players = this.players.filter(p => p !== this.players.findLast(q => q.bot))
    if (this.players.length >= MAX_PLAYERS) return 'החדר מלא. יש בו כבר 4 שחקנים.'
    const p = this.seat(look, send, now)
    this.host ||= p.id
    return p
  }

  private seat(look: Look, send: Send | null, now: number): Player {
    const free = (want: number, used: number[], count: number) => {
      while (used.includes(want)) want = (want + 1) % count
      return want
    }
    const p: Player = {
      id: randomUUID().slice(0, 8), token: randomUUID(),
      name: look.name,
      char: free(look.char, this.players.map(q => q.char), CHAR_COUNT),
      color: free(look.color, this.players.map(q => q.color), COLOR_COUNT),
      ready: !send, on: true, gone: false, bot: !send, score: 0, send, offAt: now, rtt: 200, down: false,
    }
    this.players.push(p)
    return p
  }

  back(token: string, send: Send, now: number): Player | null {
    const p = this.players.find(q => q.token === token && !q.gone)
    if (!p) return null
    p.send?.(JSON.stringify({ t: 'moved' } satisfies ServerMsg))
    p.send = send
    this.lift(p, now)
    p.on = true
    return p
  }

  /** The connection dropped. The seat waits. */
  drop(p: Player, now: number) {
    p.on = false
    p.send = null
    p.offAt = now
    this.lift(p, now)
    this.sync()
  }

  private leave(p: Player, now: number) {
    p.on = false
    p.send = null
    p.offAt = now
    this.lift(p, now)
    this.expel(p)
    this.sync()
  }

  private expel(p: Player) {
    if (this.phase === 'lobby' || this.phase === 'podium') this.players = this.players.filter(q => q !== p)
    else p.gone = true
    if (p.id === this.host) this.host = this.players.find(q => q.on && !q.bot)?.id ?? this.players.find(q => !q.gone && !q.bot)?.id ?? ''
  }

  private lift(p: Player, now: number) {
    if (p.down && this.phase === 'play' && this.active.includes(p.id)) this.sim!.release(p.id, { at: now, lag: 0 })
    p.down = false
  }

  /** Nobody is here any more and nobody is about to return. */
  dead(now: number): boolean {
    const wait = this.phase === 'lobby' || this.phase === 'podium' ? LOBBY_BACK_MS : BACK_MS
    return this.players.every(p => p.bot || p.gone || (!p.on && now - p.offAt > wait))
  }

  // ---- messages ----

  handle(p: Player, m: ClientMsg, now: number) {
    const isHost = p.id === this.host
    switch (m.t) {
      case 'in': return this.input(p, m.d, m.at, m.v, now)
      case 'leave': return this.leave(p, now)
      case 'ready':
        if (this.phase !== 'lobby') return
        p.ready = m.on
        return this.sync()
      case 'set': {
        if (this.phase !== 'lobby' || !isHost) return
        const picks = m.picks.slice(0, m.rounds)
        if (!validPicks(picks, m.rounds, READY_IDS)) return
        this.rounds = m.rounds
        this.mode = m.mode
        this.picks = picks
        return this.sync()
      }
      case 'bot':
        if (this.phase !== 'lobby' || !isHost || this.players.length >= MAX_PLAYERS) return
        this.seat({ name: BOT_NAMES.find(n => !this.players.some(q => q.name === n))!, char: Math.floor(this.rng() * CHAR_COUNT), color: Math.floor(this.rng() * COLOR_COUNT) }, null, now)
        return this.sync()
      case 'unbot':
        if (this.phase !== 'lobby' || !isHost) return
        this.players = this.players.filter(q => !(q.bot && q.id === m.id))
        return this.sync()
      case 'start':
        if (isHost && this.canStart()) this.startCup(now)
        return
      case 'again':
        if (isHost && this.phase === 'podium') this.toLobby()
        return
    }
  }

  canStart(): boolean {
    const here = this.players.filter(p => p.on)
    return this.phase === 'lobby' && here.length >= 2
      && here.every(p => p.ready || p.id === this.host)
      && (this.mode === 'random' || this.picks.length === this.rounds)
  }

  private input(p: Player, down: boolean, at: number, seen: number, now: number) {
    if (this.phase !== 'play' || !this.active.includes(p.id) || p.down === down) return
    p.down = down
    const input = { at: fairTime(at, now, p.rtt), lag: Math.min(Math.max(this.simAt - seen, 0), 400) / 1000 }
    if (down) this.sim!.press(p.id, input)
    else this.sim!.release(p.id, input)
  }

  // ---- the cup ----

  private startCup(now: number) {
    this.players = this.players.filter(p => p.on)
    for (const p of this.players) p.score = 0
    this.plan = this.mode === 'pick' ? this.picks : drawGames(READY_IDS, this.rounds, this.rng)
    this.round = 0
    this.tieBreaks = 0
    this.champs = []
    this.nextRound(now)
  }

  private nextRound(now: number) {
    this.round++
    this.begin(this.plan[this.round - 1], this.players.filter(p => !p.gone).map(p => p.id), now)
  }

  private begin(game: number, ids: string[], now: number) {
    this.phase = 'intro'
    this.game = game
    this.active = ids
    this.gained = {}
    this.introAt = now
    // A game the host picked is already known, so it needs no drum roll.
    this.startAt = now + (this.mode === 'pick' && !this.tieBreaks ? INTRO_PICK_MS : INTRO_RANDOM_MS)
    this.simAt = this.startAt
    this.events = []
    for (const p of this.players) p.down = false
    this.sim = gameById(game).start({ ids, rng: this.rng, emit: (k, x, y, p) => this.events.push({ k, x: Math.round(x), y: Math.round(y), p }) })
    this.sync()
    this.snapshot(now)
  }

  private settle(rank: Ranking, now: number) {
    if (this.tieBreaks) {
      if (rank[0].length === 1 || this.tieBreaks >= MAX_TIE_BREAKS) return this.podium(rank[0])
      return this.tieBreak(rank[0], now)
    }
    this.gained = pointsFor(rank)
    for (const p of this.players) p.score += this.gained[p.id] ?? 0
    this.phase = 'results'
    this.until = now + RESULTS_MS
    this.sync()
  }

  private afterResults(now: number) {
    if (this.round < this.rounds) return this.nextRound(now)
    const here = this.players.filter(p => !p.gone)
    const best = Math.max(...here.map(p => p.score))
    const top = here.filter(p => p.score === best).map(p => p.id)
    if (top.length === 1) this.podium(top)
    else this.tieBreak(top, now)
  }

  private tieBreak(ids: string[], now: number) {
    this.tieBreaks++
    this.begin(drawGames(READY_IDS, 1, this.rng)[0], ids, now)
  }

  private podium(champs: string[]) {
    this.phase = 'podium'
    this.champs = champs
    this.sim = null
    this.sync()
  }

  private toLobby() {
    this.phase = 'lobby'
    this.sim = null
    this.players = this.players.filter(p => !p.gone)
    for (const p of this.players) { p.ready = p.bot; p.score = 0 }
    this.sync()
  }

  // ---- clock ----

  tick(now: number) {
    this.checkPeople(now)
    if (this.phase === 'intro' && now >= this.startAt) { this.phase = 'play'; this.sync() }
    if (this.phase === 'play' || this.phase === 'over') {
      const before = this.phase
      let stepped = false
      while (now - this.simAt >= TICK_MS) {
        this.simAt += TICK_MS
        stepped = true
        if (this.phase === 'play') this.playBots()
        this.sim!.step(TICK_MS / 1000, (this.simAt - this.startAt) / 1000, this.simAt)
        if (this.phase === 'play' && (this.sim!.rank() || this.simAt - this.startAt > GAME_CAP_MS)) {
          this.phase = 'over'
          this.until = now + OVER_MS
        }
      }
      if (stepped) this.snapshot(this.simAt)
      if (this.phase !== before) this.sync()
      if (this.phase === 'over' && now >= this.until) this.settle(this.sim!.rank() ?? [this.active], now)
    }
    else if (this.phase === 'results' && now >= this.until) this.afterResults(now)
  }

  /** Bots, and players whose connection is down, are played by the game itself. */
  private playBots() {
    for (const p of this.players) {
      if (!this.active.includes(p.id) || !(p.bot || !p.on)) continue
      const want = this.sim!.bot(p.id)
      if (want === p.down) continue
      p.down = want
      if (want) this.sim!.press(p.id, { at: this.simAt, lag: 0 })
      else this.sim!.release(p.id, { at: this.simAt, lag: 0 })
    }
  }

  private checkPeople(now: number) {
    const cup = this.phase !== 'lobby' && this.phase !== 'podium'
    let changed = false
    for (const p of this.players) if (!p.on && !p.gone && now - p.offAt > (cup ? BACK_MS : LOBBY_BACK_MS)) { this.expel(p); changed = true }
    const host = this.players.find(p => p.id === this.host)
    const other = this.players.find(p => p.on && !p.bot && p !== host)
    if (host && !host.on && other && now - host.offAt > HOST_AWAY_MS) { this.host = other.id; changed = true }
    if (cup && this.players.filter(p => !p.gone).length < 2) return this.toLobby()
    if (changed) this.sync()
  }

  // ---- sending ----

  info(): RoomInfo {
    return {
      code: this.code, phase: this.phase, host: this.host, rounds: this.rounds, mode: this.mode, picks: this.picks,
      players: this.players.map(({ id, name, char, color, ready, on, gone, bot, score }) => ({ id, name, char, color, ready, on, gone, bot, score })),
      round: this.round, game: this.game, active: this.active, tie: this.tieBreaks > 0,
      introAt: this.introAt, startAt: this.startAt, gained: this.gained, champs: this.champs,
    }
  }

  sync() {
    const raw = JSON.stringify({ t: 'room', room: this.info() } satisfies ServerMsg)
    for (const p of this.players) p.send?.(raw)
  }

  /** Also called for one player who just came back. */
  snapshot(ts: number, only?: Player) {
    if (!this.sim) return
    const ev = only ? [] : this.events
    for (const p of only ? [only] : this.players) p.send?.(JSON.stringify({ t: 's', ts: Math.round(ts * 10) / 10, v: this.sim.view(p.id), ev } satisfies ServerMsg))
    if (!only) this.events = []
  }
}
