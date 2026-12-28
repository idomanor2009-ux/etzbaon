import '@fontsource-variable/fredoka'
import './style.css'
import { CHAR_COUNT, COLOR_COUNT, type Look, type RoomInfo, type ServerMsg } from '../shared/protocol.ts'
import { closeGrid, entry, h, hudFor, intro, lobby, podium, results, spin, toast, type Stage } from './ui.ts'
import { connect, oldSeat, send, serverNow, takeSeat } from './net.ts'
import { onSnap, setRoom } from './play.ts'
import { isMuted, play, toggleMute, unlock } from './sound.ts'

const screen = document.querySelector<HTMLElement>('#screen')!
const hud = document.querySelector<HTMLElement>('#hud')!
const linkEl = document.querySelector<HTMLElement>('#link')!
const mute = document.querySelector<HTMLButtonElement>('#mute')!

let room: RoomInfo | null = null
let me = ''
let stage: Stage | '' = ''
/** Settings I changed that the server has not confirmed yet. An older update must not undo them on my screen. */
let mine: Pick<RoomInfo, 'rounds' | 'mode' | 'picks'> | null = null

const roomUrl = (code: string) => `${location.origin}/?r=${code}`
const codeInUrl = () => new URLSearchParams(location.search).get('r')?.match(/^\d{4}$/)?.[0] ?? ''

const look: Look = { name: '', char: Math.floor(Math.random() * CHAR_COUNT), color: Math.floor(Math.random() * COLOR_COUNT) }
try {
  const old = JSON.parse(localStorage.getItem('look') ?? '{}')
  if (typeof old.name === 'string') look.name = old.name
  if (old.char in Array(CHAR_COUNT).fill(0)) look.char = old.char
  if (old.color in Array(COLOR_COUNT).fill(0)) look.color = old.color
} catch { /* private mode or an old value */ }

function show(name: string, ...els: HTMLElement[]) {
  document.body.dataset.screen = name
  screen.replaceChildren(...els)
}

/** Android can hide the browser bar and turn the screen by itself. Elsewhere this does nothing. */
async function goWide() {
  unlock()
  if (!matchMedia('(pointer: coarse)').matches) return
  try {
    await document.documentElement.requestFullscreen?.({ navigationUI: 'hide' })
    await (window.screen.orientation as any)?.lock?.('landscape')
  } catch { /* not supported */ }
}

const ask = (m: Parameters<typeof send>[0]) => { if (!send(m)) toast('עוד אין חיבור לשרת. נסו שוב בעוד רגע.') }

function showEntry() {
  room = null
  me = ''
  mine = null
  setRoom(null, '')
  closeGrid()
  const code = codeInUrl()
  const old = oldSeat()
  const canBack = old && (!code || old.code === code)
  show('entry', entry(look, code || (canBack ? old.code : ''), {
    create: l => { void goWide(); ask({ t: 'create', look: l }) },
    join: (c, l) => { void goWide(); ask({ t: 'join', code: c, look: l }) },
    back: canBack ? () => { void goWide(); ask({ t: 'back', code: old.code, token: old.token }) } : null,
  }, l => { try { localStorage.setItem('look', JSON.stringify(l)) } catch { /* private mode */ } }))
}

function leave() {
  send({ t: 'leave' })
  takeSeat(null)
  history.replaceState(null, '', '/')
  showEntry()
}

async function share() {
  const url = roomUrl(room!.code)
  try {
    if (navigator.share) await navigator.share({ title: 'אצבעון', text: `בואו לשחק אצבעון. קוד החדר: ${room!.code}`, url })
    else { await navigator.clipboard.writeText(url); toast('הקישור הועתק') }
  } catch (e) { if ((e as Error).name !== 'AbortError') toast(`הקישור לחדר: ${url}`) }
}

function render() {
  if (!room) return
  const r = room
  if (r.phase === 'lobby') {
    const scroll = screen.querySelector('.games')?.scrollTop ?? 0
    show('lobby', lobby(r, me, roomUrl(r.code), {
      set: s => {
        // Shown at once here, and the server's copy follows.
        mine = { rounds: s.rounds, mode: s.mode, picks: s.picks }
        room = { ...r, ...mine }
        send({ t: 'set', ...mine })
        render()
      },
      ready: on => { void goWide(); ask({ t: 'ready', on }) },
      start: () => { void goWide(); ask({ t: 'start' }) },
      leave, share,
      bot: () => ask({ t: 'bot' }),
      unbot: id => ask({ t: 'unbot', id }),
    }))
    screen.querySelector('.games')?.scrollTo(0, scroll)
  } else if (r.phase === 'results') show('results', results(r, me))
  else if (r.phase === 'podium') show('podium', podium(r, me, () => ask({ t: 'again' }), leave))
  else {
    hud.replaceChildren(...hudFor(r, me))
    delete hud.dataset.done
    stage = ''
    showStage()
  }
}

/** Reveal, explanation and 3-2-1 all follow the server's clock, so every phone counts together. */
let spins = 0
function showStage() {
  if (!room || !['intro', 'play', 'over'].includes(room.phase)) return
  const left = room.startAt - serverNow()
  const reel = room.startAt - room.introAt > 7000 && serverNow() - room.introAt < 1700
  const next: Stage | '' = room.phase === 'over' || left < -600 ? '' : left <= 0 ? 'go' : left <= 3000 ? (String(Math.ceil(left / 1000)) as Stage) : reel ? 'reel' : 'card'
  if (next !== stage) {
    stage = next
    if (next === '3' || next === '2' || next === '1') play('tick')
    else if (next === 'go') play('go')
    else if (next === 'card') play('reveal')
    if (next) show(next === 'reel' || next === 'card' ? 'intro' : 'count', intro(room, next, me))
    else show('play')
  }
  if (stage === 'reel') { spin(screen, spins++); play('reel') }
}
setInterval(showStage, 90)

function onMsg(m: ServerMsg) {
  if (m.t === 's') return onSnap(m)
  if (m.t === 'you') {
    me = m.id
    history.replaceState(null, '', `/?r=${m.code}`)
  } else if (m.t === 'room') {
    const was = room?.phase
    room = m.room
    const same = JSON.stringify([room.rounds, room.mode, room.picks]) === JSON.stringify([mine?.rounds, mine?.mode, mine?.picks])
    if (same || room.phase !== 'lobby' || room.host !== me) mine = null
    if (mine) room = { ...room, ...mine }
    setRoom(room, me)
    if (room.phase !== was) {
      if (room.phase === 'over') play('end')
      if (room.phase === 'podium') play('win')
      if (room.phase === 'lobby' && was && was !== 'podium') toast('נשארת לבד, אז הגביע נעצר')
    }
    // During a game only the faces at the sides may change.
    if (room.phase === was && ['intro', 'play', 'over'].includes(was) && stage) return
    if ((room.phase === 'play' || room.phase === 'over') && (was === 'intro' || was === 'play')) return
    render()
  } else if (m.t === 'err') {
    toast(m.m)
    if (m.lost || !room) showEntry()
  } else if (m.t === 'moved') {
    setRoom(null, '')
    room = null
    show('wait', h('p', { class: 'note' }, 'המשחק שלך נפתח בכרטיסייה אחרת. אפשר לסגור את זו.'))
  }
}

function paintMute() {
  mute.setAttribute('aria-label', isMuted() ? 'הפעלת צלילים' : 'השתקה')
  mute.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M3 9v6h4l6 5V4L7 9z"/><path fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" d="${isMuted() ? 'M16.5 9.5l5 5m0-5l-5 5' : 'M16.5 8.5a5 5 0 010 7M19 6a8.5 8.5 0 010 12'}"/></svg>`
}
mute.addEventListener('click', () => { unlock(); toggleMute(); paintMute() })
paintMute()
document.addEventListener('contextmenu', e => e.preventDefault())
document.addEventListener('pointerdown', unlock)

/** Without this the phone goes to sleep while its owner waits for the others. */
async function stayAwake() { try { await navigator.wakeLock?.request('screen') } catch { /* low battery */ } }
document.addEventListener('visibilitychange', () => { if (!document.hidden) void stayAwake() })
document.addEventListener('pointerdown', () => void stayAwake(), { once: true })

connect(onMsg, up => { linkEl.hidden = up })
let hasSeat = false
try { hasSeat = !!sessionStorage.getItem('seat') } catch { /* private mode */ }
if (hasSeat) show('wait', h('p', { class: 'note' }, 'חוזרים לחדר…'))
else showEntry()
