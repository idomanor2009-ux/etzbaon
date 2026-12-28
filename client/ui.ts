import qrcode from 'qrcode-generator'
import { ROUND_OPTIONS } from '../shared/cup.ts'
import { MAX_PLAYERS, NAME_MAX, type Look, type Mode, type PlayerInfo, type RoomInfo } from '../shared/protocol.ts'
import { GAMES, READY_IDS, gameById } from '../games/index.ts'
import { CHARS, COLORS, drawChar, trophy } from '../games/art.ts'
import type { G, Game } from '../games/types.ts'

type Kid = Node | string | number | false | null | undefined
/** Builds one element. Text always goes in as text, so a nickname can never become code. */
export function h(tag: string, props: Record<string, any> = {}, ...kids: Kid[]): HTMLElement {
  const el = document.createElement(tag)
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v)
    else if (k === 'class') el.className = v
    else if (k === 'style' || k.includes('-')) el.setAttribute(k, v)
    else (el as any)[k] = v
  }
  for (const kid of kids) if (kid !== false && kid != null) el.append(kid instanceof Node ? kid : String(kid))
  return el
}

function picture(cls: string, draw: (g: G) => void): HTMLElement {
  const c = h('canvas', { class: cls, width: 240, height: 240, 'aria-hidden': 'true' }) as HTMLCanvasElement
  const g = c.getContext('2d')!
  g.scale(2.4, 2.4)
  draw(g)
  return c
}
type Mood = 'happy' | 'sad' | 'wow'
export const face = (p: { char: number; color: number }, mood: Mood = 'happy') => picture('face', g => drawChar(g, p, 50, 47, 38, { mood }))
const icon = (game: Game) => picture('icon', g => game.icon(g))
const tint = (p: { color: number }) => `--c:${COLORS[p.color].main};--d:${COLORS[p.color].dark};--l:${COLORS[p.color].light}`
const button = (cls: string, text: string, onclick: () => void, disabled = false) => h('button', { type: 'button', class: cls, onclick, disabled }, text)

// ---- entry ----

export type EntryActions = { create(l: Look): void; join(code: string, l: Look): void; back: (() => void) | null }

export function entry(look: Look, code: string, act: EntryActions, changed: (l: Look) => void): HTMLElement {
  const hero = h('div', { class: 'hero' })
  const chars = h('div', { class: 'row', role: 'radiogroup', 'aria-label': 'דמות' })
  const colors = h('div', { class: 'row', role: 'radiogroup', 'aria-label': 'צבע' })
  const name = h('input', {
    id: 'name', maxLength: NAME_MAX, value: look.name, placeholder: 'איך קוראים לך?', autocomplete: 'off', enterKeyHint: 'done',
    oninput: () => { look.name = name.value; changed(look) },
  }) as HTMLInputElement
  const codeBox = h('input', {
    id: 'code', maxLength: 4, inputMode: 'numeric', value: code, placeholder: '0000', autocomplete: 'off', 'aria-label': 'קוד החדר',
    oninput: () => { codeBox.value = codeBox.value.replace(/\D/g, '') },
  }) as HTMLInputElement

  const paint = () => {
    changed(look)
    hero.replaceChildren(face(look), h('div', { class: 'heroName' }, CHARS[look.char].name))
    chars.replaceChildren(...CHARS.map((c, i) => h('button', {
      type: 'button', class: 'pick', role: 'radio', 'aria-checked': String(i === look.char), 'aria-label': c.name,
      onclick: () => { look.char = i; paint() },
    }, face({ char: i, color: look.color }))))
    colors.replaceChildren(...COLORS.map((c, i) => h('button', {
      type: 'button', class: 'dot', role: 'radio', 'aria-checked': String(i === look.color), 'aria-label': c.name, style: tint({ color: i }),
      onclick: () => { look.color = i; paint() },
    })))
  }
  paint()

  const needName = (go: () => void) => () => {
    if (look.name.trim()) return go()
    name.focus()
    toast('כתבו כינוי, כדי שכולם ידעו מי אתם')
  }
  const join = needName(() => (codeBox.value.length === 4 ? act.join(codeBox.value, look) : (codeBox.focus(), toast('קוד חדר הוא 4 ספרות'))))
  const create = needName(() => act.create(look))

  return h('form', { class: 'entry', onsubmit: (e: Event) => { e.preventDefault(); (document.activeElement as HTMLElement)?.blur() } },
    h('header', {}, h('h1', {}, 'אצבעון'), h('p', {}, 'משחק מסיבה לאצבע אחת, כל אחד מהטלפון שלו'), hero),
    h('div', { class: 'fields' },
      name, chars, colors,
      act.back && button('gold', `חזרה לחדר ${code}`, act.back),
      code
        ? h('div', { class: 'actions' }, button(act.back ? 'plain' : 'gold', `כניסה לחדר ${code}`, join), button('plain', 'חדר חדש', create))
        : h('div', { class: 'actions' }, button('gold', 'חדר חדש', create), h('div', { class: 'joinBox' }, codeBox, button('plain', 'כניסה', join))),
    ))
}

// ---- lobby ----

export type LobbyActions = {
  set(s: Pick<RoomInfo, 'rounds' | 'mode' | 'picks'>): void
  ready(on: boolean): void
  start(): void
  leave(): void
  share(): void
  bot(): void
  unbot(id: string): void
}

let gridOpen = false
export const closeGrid = () => { gridOpen = false }

function qr(url: string): HTMLElement {
  const q = qrcode(0, 'M')
  q.addData(url)
  q.make()
  const n = q.getModuleCount(), px = 6, pad = 3
  const c = h('canvas', { class: 'qr', width: (n + pad * 2) * px, height: (n + pad * 2) * px, role: 'img', 'aria-label': 'קוד QR לכניסה לחדר' }) as HTMLCanvasElement
  const g = c.getContext('2d')!
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height)
  g.fillStyle = '#15235C'
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) g.fillRect((x + pad) * px, (y + pad) * px, px, px)
  return c
}

/** While there are fewer games than rounds, the same game may be picked again. */
const repeats = (rounds: number) => READY_IDS.length < rounds
const fit = (picks: number[], rounds: number) => (repeats(rounds) ? picks : [...new Set(picks)]).slice(0, rounds)

export function lobby(room: RoomInfo, me: string, url: string, act: LobbyActions): HTMLElement {
  const isHost = room.host === me
  const mine = room.players.find(p => p.id === me)!
  const here = room.players.filter(p => p.on)
  const waiting = here.filter(p => !p.ready && p.id !== room.host)
  const missing = room.mode === 'pick' ? room.rounds - room.picks.length : 0
  const set = (s: Partial<RoomInfo>) => {
    const rounds = s.rounds ?? room.rounds
    act.set({ rounds, mode: s.mode ?? room.mode, picks: fit(s.picks ?? room.picks, rounds) })
  }
  if (!isHost) gridOpen = false

  const seats = h('section', { class: 'seats', 'aria-label': 'שחקנים' },
    ...Array.from({ length: MAX_PLAYERS }, (_, i) => {
      const p = room.players[i]
      if (!p) return isHost ? h('button', { type: 'button', class: 'seat empty', onclick: act.bot }, h('b', {}, '+'), 'הוספת בוט') : h('div', { class: 'seat empty' }, 'מקום פנוי')
      const state = p.bot ? 'שחקן מחשב' : !p.on ? 'אין חיבור' : p.id === room.host ? 'מארח' : p.ready ? 'מוכן' : 'עוד לא מוכן'
      return h('div', { class: `seat${p.on ? '' : ' away'}${p.ready || p.id === room.host ? ' ready' : ''}`, style: tint(p) },
        face(p), h('strong', {}, p.name), h('span', {}, p.id === me ? `${state} (אני)` : state),
        p.bot && isHost && h('button', { type: 'button', class: 'remove', 'aria-label': `הסרת ${p.name}`, onclick: () => act.unbot(p.id) }, '✕'))
    }))

  const seg = <T,>(label: string, options: [T, string][], now: T, pick: (v: T) => void) =>
    h('div', { class: 'seg', role: 'radiogroup', 'aria-label': label },
      ...options.map(([v, text]) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(v === now), disabled: !isHost, onclick: () => pick(v) }, text)))

  const slots = Array.from({ length: room.rounds }, (_, i) => {
    const id = room.picks[i]
    if (!id) return h('div', { class: 'slot' }, i + 1)
    const game = gameById(id)
    return h('button', {
      type: 'button', class: 'slot full', disabled: !isHost, 'aria-label': isHost ? `הסרת ${game.name}` : game.name,
      onclick: () => set({ picks: room.picks.filter((_, k) => k !== i) }),
    }, icon(game))
  })

  const settings = h('section', { class: 'settings' },
    h('h2', {}, isHost ? 'כמה סיבובים?' : 'סיבובים בגביע'),
    seg('סיבובים', ROUND_OPTIONS.map(n => [n, String(n)] as [number, string]), room.rounds, rounds => set({ rounds })),
    h('h2', {}, isHost ? 'מי בוחר משחקים?' : 'בחירת המשחקים'),
    seg<Mode>('בחירת משחקים', [['random', 'אקראי'], ['pick', isHost ? 'בחירה שלי' : 'המארח בוחר']], room.mode, mode => { gridOpen = mode === 'pick'; set({ mode }) }),
    room.mode === 'random'
      ? h('p', {}, 'המשחקים מוגרלים, וכל אחד מתגלה ממש לפני הסיבוב שלו.')
      : h('div', { class: 'slots' }, ...slots),
    isHost && room.mode === 'pick' && button('plain', missing ? `בחירת משחקים (${room.picks.length} מתוך ${room.rounds})` : 'החלפת משחקים', () => { gridOpen = true; set({}) }),
  )

  const why = here.length < 2 ? 'מחכים לעוד שחקן או בוט' : missing ? (missing === 1 ? 'נשאר לבחור משחק אחד' : `נשאר לבחור ${missing} משחקים`)
    : waiting.length ? (waiting.length === 1 ? `מחכים ל־${waiting[0].name}` : 'מחכים שכולם ילחצו מוכן') : ''
  const main = isHost
    ? button('gold big', why || 'מתחילים את הגביע', act.start, !!why)
    : button(`big ${mine.ready ? 'plain' : 'gold'}`, mine.ready ? 'מוכן! לחיצה מבטלת' : 'מוכן', () => act.ready(!mine.ready))

  const invite = h('section', { class: 'invite' },
    h('h2', {}, 'קוד החדר'),
    h('div', { class: 'code', dir: 'ltr' }, room.code),
    qr(url),
    button('plain', 'שיתוף קישור', act.share),
    button('link', 'יציאה מהחדר', act.leave),
  )
  return h('div', { class: 'lobby' }, seats, h('div', { class: 'mid' }, settings, main), invite, gridOpen && room.mode === 'pick' && grid(room, set, act))
}

function grid(room: RoomInfo, set: (s: Partial<RoomInfo>) => void, act: LobbyActions): HTMLElement {
  const full = room.picks.length === room.rounds
  const again = repeats(room.rounds)
  return h('div', { class: 'gridPanel', role: 'dialog', 'aria-label': 'בחירת משחקים' },
    h('div', { class: 'gridHead' },
      h('h2', {}, full ? 'בחרת את כל המשחקים' : 'בחרו משחקים לפי הסדר'),
      h('div', { class: 'count' }, `${room.picks.length} מתוך ${room.rounds}`),
      button('gold', 'סיום', () => { gridOpen = false; act.set(room) })),
    again && h('p', {}, 'בינתיים יש פחות משחקים מסיבובים, אז אפשר לבחור משחק יותר מפעם אחת.'),
    h('div', { class: 'games' }, ...GAMES.map(game => {
      const at = room.picks.flatMap((id, i) => (id === game.id ? [i] : []))
      const blocked = full && !at.length
      return h('div', { class: `game${at.length ? ' on' : ''}`, style: `--t:${game.tint}` },
        h('button', {
          type: 'button', disabled: full && (again || blocked), 'aria-pressed': String(at.length > 0),
          onclick: () => set({ picks: at.length && !again ? room.picks.filter(id => id !== game.id) : [...room.picks, game.id] }),
        }, icon(game), h('strong', {}, game.name)),
        at.length > 0 && h('button', {
          type: 'button', class: 'undo', 'aria-label': `ביטול ${game.name}`,
          onclick: () => set({ picks: room.picks.filter((_, i) => i !== at.at(-1)) }),
        }, at.map(i => i + 1).join(', '), h('span', {}, 'ביטול')),
      )
    })))
}

// ---- before a round ----

export type Stage = 'reel' | 'card' | '3' | '2' | '1' | 'go'

export function intro(room: RoomInfo, stage: Stage, me: string): HTMLElement {
  const game = gameById(room.game)
  const title = room.tie ? 'סיבוב הכרעה' : `סיבוב ${room.round} מתוך ${room.rounds}`
  const watching = !room.active.includes(me)
  const names = room.active.map(id => room.players.find(p => p.id === id)?.name).join(' נגד ')
  if (stage === 'reel') {
    const reel = h('div', { class: 'reel' })
    return h('div', { class: 'intro' }, h('h2', {}, title), reel, room.tie && h('p', {}, names))
  }
  if (stage === 'card') return h('div', { class: 'intro' },
    h('h2', {}, title), h('div', { class: 'card', style: `--t:${game.tint}` }, icon(game), h('h1', {}, game.name)),
    h('p', { class: 'how' }, game.how), watching && h('p', {}, `הפעם אתם צופים: ${names}`))
  return h('div', { class: 'count321' }, h('div', { class: 'num' }, stage === 'go' ? 'קדימה' : stage), stage !== 'go' && h('p', { class: 'how' }, watching ? `אתם צופים: ${names}` : game.how))
}

/** The drum roll of a random round: game pictures flash by. */
export function spin(el: HTMLElement, n: number) {
  const game = GAMES[n % GAMES.length]
  el.querySelector('.reel')?.replaceChildren(h('div', { class: 'card', style: `--t:${game.tint}` }, icon(game), h('h1', {}, game.name)))
}

export function hudFor(room: RoomInfo, me: string): HTMLElement[] {
  const chips = room.active.map(id => room.players.find(p => p.id === id)!).filter(Boolean)
    .map(p => h('div', { class: `chip${p.id === me ? ' me' : ''}${p.on ? '' : ' away'}`, style: tint(p), 'data-id': p.id }, face(p), h('b', {}, '')))
  const half = Math.ceil(chips.length / 2)
  return [h('div', {}, ...chips.slice(0, half)), h('div', {}, ...chips.slice(half))]
}

// ---- after a round ----

const byScore = (room: RoomInfo) => [...room.players].sort((a, b) => b.score - a.score)

export function results(room: RoomInfo, me: string): HTMLElement {
  const best = Math.max(...room.players.map(p => p.score))
  const tied = room.players.filter(p => p.score === best && !p.gone).length > 1
  const last = room.round === room.rounds
  return h('div', { class: 'results' },
    h('h2', {}, `אחרי סיבוב ${room.round} מתוך ${room.rounds}`),
    h('ol', {}, ...byScore(room).map((p, i) => h('li', { class: p.id === me ? 'me' : '', style: `${tint(p)};--i:${i}` },
      face(p, room.gained[p.id] === 4 ? 'wow' : 'happy'),
      h('strong', {}, p.name, p.gone && h('small', {}, ' יצא מהמשחק')),
      h('span', { class: 'plus' }, p.id in room.gained ? `+${room.gained[p.id]}` : ''),
      h('b', {}, p.score)))),
    h('p', {}, !last ? 'הסיבוב הבא מתחיל עוד רגע' : tied ? 'תיקו בראש! מיד סיבוב הכרעה' : 'מיד עולים לפודיום'))
}

export function podium(room: RoomInfo, me: string, again: () => void, leave: () => void): HTMLElement {
  const champ = (p: PlayerInfo) => room.champs.includes(p.id)
  const ahead = (p: PlayerInfo) => room.players.filter(q => q !== p && !champ(p) && (champ(q) || q.score > p.score)).length
  const order = byScore(room).sort((a, b) => ahead(a) - ahead(b))
  const winners = room.players.filter(champ).map(p => p.name)
  // The winner stands in the middle.
  const stand = order.length > 2 ? [order[1], order[0], ...order.slice(2)] : order
  const confetti = Array.from({ length: 36 }, (_, i) =>
    h('i', { style: `--x:${Math.random() * 100}vw;--w:${Math.random() * 3}s;--s:${2.6 + Math.random() * 2}s;--c:${COLORS[i % 6].main}` }))
  return h('div', { class: 'podium' },
    h('div', { class: 'confetti', 'aria-hidden': 'true' }, ...confetti),
    h('h1', {}, winners.length > 1 ? `${winners.join(' ו־')} חולקים את הגביע` : `${winners[0]} זוכה באצבעון הזהב`),
    h('div', { class: 'stand' }, ...stand.map(p => h('div', { class: `step p${ahead(p) + 1}`, style: tint(p) },
      champ(p) && picture('cup', trophy), face(p, champ(p) ? 'wow' : 'happy'), h('strong', {}, p.name),
      h('div', { class: 'block' }, h('b', {}, ahead(p) + 1), h('span', {}, p.score === 1 ? 'נקודה אחת' : `${p.score} נקודות`))))),
    h('div', { class: 'actions' },
      room.host === me ? button('gold', 'גביע חדש', again) : h('p', {}, 'המארח יכול לפתוח גביע חדש באותו חדר'),
      button('link', 'יציאה מהחדר', leave)))
}

const toastEl = document.querySelector<HTMLElement>('#toast')!
let toastTimer = 0
export function toast(text: string) {
  toastEl.textContent = text
  toastEl.classList.add('on')
  clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => toastEl.classList.remove('on'), 3500)
}
