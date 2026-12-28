import type { ClientMsg, ServerMsg } from '../shared/protocol.ts'

/** The connection: one socket, a clock shared with the server, and coming back alone after a drop. */
export type Seat = { code: string; token: string; id: string }

let ws: WebSocket | null = null
let seat: Seat | null = null
let onMsg: (m: ServerMsg) => void = () => {}
let onLink: (up: boolean) => void = () => {}
let tries = 0
let retry = 0
let heardAt = 0
let parked = false            // the game moved to another tab

// The sample with the shortest trip has the least error, so it sets the clock.
let samples: { rtt: number; offset: number }[] = []
let offset = 0

export const serverNow = (local = performance.now()) => local + offset
export const isUp = () => ws?.readyState === WebSocket.OPEN

// sessionStorage keeps each tab a separate player. localStorage remembers the seat if the tab was closed.
const store = (kind: 'sessionStorage' | 'localStorage', v?: Seat | null): Seat | null => {
  try {
    const s = window[kind]
    if (v === null) s.removeItem('seat')
    else if (v) s.setItem('seat', JSON.stringify(v))
    return JSON.parse(s.getItem('seat') ?? 'null')
  } catch { return null }
}
export const oldSeat = () => store('localStorage')
export function takeSeat(s: Seat | null) {
  seat = s
  store('sessionStorage', s)
  store('localStorage', s)
}

export function send(m: ClientMsg): boolean {
  if (!isUp()) return false
  ws!.send(JSON.stringify(m))
  return true
}

export function connect(msg: typeof onMsg, link: typeof onLink) {
  onMsg = msg
  onLink = link
  seat = store('sessionStorage')
  open()
  setInterval(() => {
    if (!isUp()) return
    // A phone can lose the network without being told. Silence is the only sign.
    if (performance.now() - heardAt > 7000) return drop()
    ping()
  }, 2000)
  const wake = () => { if (!document.hidden && !isUp()) { tries = 0; open() } }
  document.addEventListener('visibilitychange', wake)
  window.addEventListener('online', wake)
  window.addEventListener('pageshow', wake)
}

const ping = () => send({ t: 'ping', c: performance.now() })

function drop() {
  const old = ws
  ws = null
  old?.close()
  onLink(false)
  if (parked) return
  clearTimeout(retry)
  retry = window.setTimeout(open, Math.min(4000, 300 * 2 ** tries++))
}

function open() {
  if (parked || ws?.readyState === WebSocket.CONNECTING || isUp()) return
  clearTimeout(retry)
  const s = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`)
  ws = s
  s.onopen = () => {
    tries = 0
    heardAt = performance.now()
    samples = []
    for (let i = 0; i < 5; i++) setTimeout(ping, i * 120)
    if (seat) send({ t: 'back', code: seat.code, token: seat.token })
    onLink(true)
  }
  s.onclose = () => { if (ws === s) drop() }
  s.onmessage = e => {
    if (ws !== s) return
    const now = performance.now()
    heardAt = now
    const m: ServerMsg = JSON.parse(e.data)
    if (m.t === 'pong') {
      const rtt = now - m.c
      samples.push({ rtt, offset: m.s + rtt / 2 - now })
      if (samples.length > 15) samples.shift()
      offset = samples.reduce((a, b) => (b.rtt < a.rtt ? b : a)).offset
      return
    }
    if (m.t === 'you') takeSeat({ code: m.code, token: m.token, id: m.id })
    if (m.t === 'err' && m.lost) takeSeat(null)
    if (m.t === 'moved') parked = true
    onMsg(m)
  }
}
