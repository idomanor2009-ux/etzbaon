import assert from 'node:assert/strict'
import test from 'node:test'
import { Room, type Player } from '../server/room.ts'
import { GAMES } from '../games/index.ts'
import type { RoomInfo } from '../shared/protocol.ts'

const look = { name: 'שחקן', char: 0, color: 0 }

/** A room with a fake clock. Thousands of game seconds run in a moment. */
function setup(n: number) {
  const room = new Room('1234')
  let now = 1000
  const seen: RoomInfo[] = []
  const players = Array.from({ length: n }, (_, i) => room.join({ ...look, name: 'p' + i }, raw => {
    const m = JSON.parse(raw)
    if (i === 0 && m.t === 'room') seen.push(m.room)
  }, now) as Player)
  const run = (ms: number, each?: () => void) => { for (const end = now + ms; now < end;) { now += 8; room.tick(now); each?.() } }
  const until = (ok: () => boolean, max = 600_000, each?: () => void) => {
    const end = now + max
    while (!ok()) { assert.ok(now < end, `נתקע בשלב ${room.phase}`); run(8, each) }
  }
  /** Everyone presses and releases at random. */
  const mash = () => { for (const p of players) if (p.on && Math.random() < 0.02) room.handle(p, { t: 'in', d: !p.down, at: now, v: now - 50 }, now) }
  const start = () => {
    for (const p of players) room.handle(p, { t: 'ready', on: true }, now)
    room.handle(players[0], { t: 'start' }, now)
  }
  return { room, players, seen, run, until, mash, start, get now() { return now } }
}

test('הצטרפות: צבע ודמות לא חוזרים, וחמישי לא נכנס', () => {
  const { room, players } = setup(4)
  assert.equal(new Set(players.map(p => p.color)).size, 4)
  assert.equal(new Set(players.map(p => p.char)).size, 4)
  assert.equal(typeof room.join(look, () => {}, 0), 'string')
})

test('רק המארח משנה הגדרות ומתחיל, ורק כשכולם מוכנים', () => {
  const { room, players: [a, b], now } = setup(2)
  room.handle(b, { t: 'set', rounds: 7, mode: 'random', picks: [] }, now)
  assert.equal(room.rounds, 3)
  room.handle(a, { t: 'start' }, now)
  assert.equal(room.phase, 'lobby')
  room.handle(b, { t: 'ready', on: true }, now)
  room.handle(b, { t: 'start' }, now)
  assert.equal(room.phase, 'lobby')
  room.handle(a, { t: 'set', rounds: 3, mode: 'pick', picks: [6, 1] }, now)
  room.handle(a, { t: 'start' }, now)
  assert.equal(room.phase, 'lobby', 'חסר משחק אחד')
  room.handle(a, { t: 'set', rounds: 3, mode: 'pick', picks: [6, 1, 28] }, now)
  room.handle(a, { t: 'start' }, now)
  assert.equal(room.phase, 'intro')
})

for (const rounds of [3, 5, 7]) for (const n of [2, 3, 4]) test(`גביע שלם: ${rounds} סיבובים, ${n} שחקנים`, () => {
  const s = setup(n)
  s.room.handle(s.players[0], { t: 'set', rounds, mode: 'random', picks: [] }, s.now)
  s.start()
  s.until(() => s.room.phase === 'podium', 3_600_000, s.mash)
  const info = s.room.info()
  assert.equal(info.round, rounds)
  assert.ok(info.champs.length >= 1)
  const best = Math.max(...info.players.map(p => p.score))
  for (const id of info.champs) assert.equal(info.players.find(p => p.id === id)!.score, best, 'האלוף הוא מהמובילים')
  const id = s.players.map(p => p.id)
  s.room.handle(s.players[0], { t: 'again' }, s.now)
  assert.equal(s.room.phase, 'lobby')
  assert.deepEqual(s.room.players.map(p => p.id), id)
  assert.ok(s.room.players.every(p => p.score === 0 && !p.ready))
})

test('המשחקים שהמארח בחר מופיעים לפי הסדר', () => {
  const s = setup(2)
  s.room.handle(s.players[0], { t: 'set', rounds: 3, mode: 'pick', picks: [28, 1, 6] }, s.now)
  s.start()
  s.until(() => s.room.phase === 'podium', 3_600_000, s.mash)
  const games = s.seen.filter((r, i) => r.phase === 'intro' && !r.tie && r.round !== s.seen[i - 1]?.round).map(r => r.game)
  assert.deepEqual(games, [28, 1, 6])
})

test('תיקו בראש: סיבוב הכרעה רק בין המובילים, והניקוד לא משתנה', () => {
  const s = setup(3)
  s.start()
  // Two leaders with the same score, just before the last table.
  s.until(() => s.room.phase === 'results' && s.room.info().round === 3, 3_600_000, s.mash)
  const [a, b, c] = s.players
  a.score = b.score = 9; c.score = 3
  s.until(() => s.room.phase === 'intro')
  const info = s.room.info()
  assert.ok(info.tie)
  assert.deepEqual([...info.active].sort(), [a.id, b.id].sort())
  s.until(() => s.room.phase === 'podium', 3_600_000, s.mash)
  assert.deepEqual([a.score, b.score, c.score], [9, 9, 3])
  assert.ok(!s.room.info().champs.includes(c.id))
})

test('תיקו שלא נשבר: אחרי 3 הכרעות הגביע משותף', () => {
  const s = setup(2)
  s.start()
  // Nobody ever touches the phone.
  s.until(() => s.room.phase === 'podium', 3_600_000)
  assert.ok(s.room.info().champs.length >= 1)
})

test('ניתוק: 30 שניות לחזור לאותו מקום ולאותו ניקוד', () => {
  const s = setup(3)
  s.start()
  s.until(() => s.room.phase === 'play')
  const b = s.players[1]
  b.score = 6
  s.room.drop(b, s.now)
  s.run(29_000)
  const back = s.room.back(b.token, () => {}, s.now)
  assert.equal(back, b)
  assert.ok(b.score >= 6)
  s.room.drop(b, s.now)
  s.run(31_000)
  assert.equal(s.room.back(b.token, () => {}, s.now), null)
  assert.ok(b.gone)
})

test('מארח שנעלם מוחלף, ומי שנשאר לבד חוזר ללובי', () => {
  const s = setup(2)
  s.start()
  s.room.drop(s.players[0], s.now)
  s.run(11_000)
  assert.equal(s.room.host, s.players[1].id)
  s.run(20_000)
  assert.equal(s.room.phase, 'lobby')
  assert.equal(s.room.players.length, 1)
  s.room.drop(s.players[1], s.now)
  assert.ok(!s.room.dead(s.now))
  s.run(301_000)
  assert.ok(s.room.dead(s.now))
})

type Player4 = 'bot' | 'idle' | 'mash'
/** Plays one whole game without a room. Returns the ranking and how long it took. */
function playOut(game: (typeof GAMES)[number], kinds: Record<string, Player4>) {
  const ids = Object.keys(kinds)
  const sim = game.start({ ids, rng: Math.random, emit() {} })
  const down = new Set<string>()
  let t = 0
  while (!sim.rank()) {
    t += 1 / 30
    assert.ok(t < 75, 'לא נגמר בזמן')
    for (const id of ids) {
      const want = kinds[id] === 'bot' ? sim.bot(id) : kinds[id] === 'mash' ? (Math.random() < 0.06) !== down.has(id) : false
      if (want === down.has(id)) continue
      const input = { at: 5000 + t * 1000, lag: kinds[id] === 'mash' ? Math.random() * 0.4 : 0 }
      if (want) { down.add(id); sim.press(id, input) } else { down.delete(id); sim.release(id, input) }
    }
    sim.step(1 / 30, t, 5000 + t * 1000)
    const raw = JSON.stringify(sim.view(ids[0]))
    assert.ok(!raw.includes('NaN') && !/"(x|y|a|r|z)":null/.test(raw), 'מספר שבור')
    assert.ok(raw.length < 6000, raw.length + ' תווים')
  }
  assert.deepEqual(sim.rank()!.flat().sort(), [...ids].sort())
  return { rank: sim.rank()!, t }
}

for (const game of GAMES) for (const n of [2, 3, 4]) test(`${game.name}: נגמר ומדרג ${n} שחקנים`, () => {
  const times: number[] = []
  for (let i = 0; i < 45; i++) {
    const kind = (['bot', 'mash', 'idle'] as const)[i % 3]
    times.push(playOut(game, Object.fromEntries(['a', 'b', 'c', 'd'].slice(0, n).map(id => [id, kind]))).t)
  }
  const min = Math.min(...times), max = Math.max(...times)
  assert.ok(min >= 15 && max <= 60, `${min.toFixed(0)} - ${max.toFixed(0)} שניות`)
})

for (const game of GAMES) test(`${game.name}: מי ששיחק טוב מנצח, והמקום ברשימה לא משנה`, () => {
  const wins = { a: 0, b: 0, c: 0, d: 0 } as Record<string, number>
  let beatIdle = 0, beatMash = 0
  const N = 60
  for (let i = 0; i < N; i++) {
    const pair = i % 2 ? ['a', 'b'] : ['b', 'a']
    const top = (kind: Player4) => playOut(game, Object.fromEntries(pair.map(id => [id, id === 'a' ? 'bot' : kind]))).rank[0]
    const x = top('idle'), y = top('mash')
    if (x.length === 1 && x[0] === 'a') beatIdle++
    if (y.length === 1 && y[0] === 'a') beatMash++
    for (const id of playOut(game, { a: 'bot', b: 'bot', c: 'bot', d: 'bot' }).rank[0]) wins[id]++
  }
  console.log(`   ${game.name}: מול שחקן שישן ${Math.round(beatIdle / N * 100)}%, מול לחיצות אקראיות ${Math.round(beatMash / N * 100)}%, 4 בוטים ${Object.values(wins).join(' ')}`)
  // The crocodile is pure luck, by design.
  if (game.id !== 19) assert.ok(beatIdle > N * 0.65 && beatMash > N * 0.6)
  assert.ok(Math.max(...Object.values(wins)) < N * 0.55, 'מקום אחד מנצח יותר מדי')
})

test('בוטים: המארח מוסיף ומסיר, חבר מחליף בוט, וגביע שלם נגמר', () => {
  const s = setup(1)
  const [a] = s.players
  for (let i = 0; i < 5; i++) s.room.handle(a, { t: 'bot' }, s.now)
  assert.equal(s.room.players.length, 4)
  assert.equal(new Set(s.room.players.map(p => p.color)).size, 4)
  s.room.handle(a, { t: 'unbot', id: s.room.players[1].id }, s.now)
  assert.equal(s.room.players.length, 3)
  s.room.handle(a, { t: 'unbot', id: a.id }, s.now)
  assert.equal(s.room.players.length, 3, 'אי אפשר להסיר בן אדם')
  s.room.handle(a, { t: 'bot' }, s.now)
  const friend = s.room.join({ ...look, name: 'חבר' }, () => {}, s.now) as Player
  assert.equal(typeof friend, 'object')
  assert.equal(s.room.players.filter(p => p.bot).length, 2)
  s.room.handle(friend, { t: 'ready', on: true }, s.now)
  s.room.handle(a, { t: 'set', rounds: 7, mode: 'random', picks: [] }, s.now)
  s.room.handle(a, { t: 'start' }, s.now)
  s.until(() => s.room.phase === 'podium', 3_600_000)
  assert.ok(s.room.players.filter(p => p.bot).some(p => p.score > a.score), 'הבוטים משחקים באמת')
  s.room.handle(friend, { t: 'leave' }, s.now)
  s.room.drop(a, s.now)
  s.run(301_000)
  assert.ok(s.room.dead(s.now), 'חדר שנשארו בו רק בוטים נמחק')
})
