// Real server, real sockets, real time. Takes about 4 minutes: npm run test:net
import assert from 'node:assert/strict'
import test from 'node:test'
import WebSocket from 'ws'
import { startServer } from '../server/index.ts'
import type { ClientMsg, RoomInfo, ServerMsg } from '../shared/protocol.ts'
import { slowProxy } from './slow.ts'

const sleep = (ms: number) => new Promise(ok => setTimeout(ok, ms))

/** A phone without a screen. Syncs its clock exactly like client/net.ts. */
class Phone {
  ws!: WebSocket
  room!: RoomInfo
  id = ''
  token = ''
  offset = 0
  best = Infinity
  snaps = 0
  gaps: number[] = []
  lastSnap = 0
  phases: string[] = []
  errors: string[] = []
  view: any = null
  onSnap: (v: any) => void = () => {}
  port: number
  constructor(port: number) { this.port = port }
  async open() {
    this.ws = new WebSocket(`ws://localhost:${this.port}/ws`)
    this.ws.on('message', d => this.got(JSON.parse(String(d))))
    await new Promise(ok => this.ws.once('open', ok))
    for (let i = 0; i < 5; i++) { this.send({ t: 'ping', c: performance.now() }); await sleep(100) }
    await sleep(400)
  }
  send(m: ClientMsg) { this.ws.send(JSON.stringify(m)) }
  now() { return performance.now() + this.offset }
  got(m: ServerMsg) {
    if (m.t === 'pong') {
      const rtt = performance.now() - m.c
      if (rtt < this.best) { this.best = rtt; this.offset = m.s + rtt / 2 - performance.now() }
    } else if (m.t === 'you') { this.id = m.id; this.token = m.token }
    else if (m.t === 'err') this.errors.push(m.m)
    else if (m.t === 'room') {
      this.room = m.room
      const p = `${m.room.phase}${m.room.round}${m.room.tie ? 't' : ''}`
      if (this.phases.at(-1) !== p) this.phases.push(p)
    } else if (m.t === 's') {
      this.snaps++
      if (this.room.phase === 'play' && this.lastSnap) this.gaps.push(performance.now() - this.lastSnap)
      this.lastSnap = this.room.phase === 'play' ? performance.now() : 0
      this.view = m.v
      this.onSnap(m.v)
    }
  }
  tap(down: boolean, at = this.now()) { this.send({ t: 'in', d: down, at, v: this.now() - 200 }) }
  async until(ok: () => boolean, max: number) {
    const end = performance.now() + max
    while (!ok()) { assert.ok(performance.now() < end, `נתקע: ${this.phases.at(-1)}`); await sleep(20) }
  }
}
const look = (i: number) => ({ name: 'טלפון ' + i, char: i, color: i })

test('4 טלפונים, 150 אלפיות השהיה לכל כיוון, גביע שלם, ואחד מתנתק באמצע', { concurrency: true }, async () => {
  const server = await startServer(0)
  const slow = await slowProxy(server.port, 150, 40)
  const phones = [0, 1, 2, 3].map(() => new Phone(slow.port))
  await Promise.all(phones.map(p => p.open()))
  const [host, ...rest] = phones
  host.send({ t: 'create', look: look(0) })
  await host.until(() => !!host.room, 3000)
  rest.forEach((p, i) => p.send({ t: 'join', code: host.room.code, look: look(i + 1) }))
  await host.until(() => host.room.players.length === 4, 3000)
  rest.forEach(p => p.send({ t: 'ready', on: true }))
  await host.until(() => host.room.players.filter(p => p.ready).length === 3, 3000)
  host.send({ t: 'start' })
  let stop = false
  const mash = phones.map(async p => {
    let d = false
    while (!stop) {
      await sleep(150 + Math.random() * 700)
      if (p.ws.readyState === WebSocket.OPEN && p.room.phase === 'play') p.tap(d = !d)
    }
  })
  // One phone loses its network in the first game and returns after 5 seconds.
  const lost = phones[2]
  await lost.until(() => lost.room.phase === 'play', 15_000)
  await sleep(3000)
  const was = lost.id
  lost.ws.terminate()
  await host.until(() => host.room.players.some(p => p.id === was && !p.on), 3000)
  await sleep(5000)
  await lost.open()
  lost.send({ t: 'back', code: host.room.code, token: lost.token })
  await host.until(() => host.room.players.every(p => p.on), 3000)
  assert.equal(lost.id, was)

  await host.until(() => host.room.phase === 'podium', 400_000)
  stop = true
  await Promise.all(mash)
  await sleep(500)
  for (const p of phones) {
    assert.deepEqual(p.room, host.room, 'כל הטלפונים רואים אותה תוצאה')
    assert.deepEqual(p.errors, [])
    const late = p.gaps.filter(g => g > 120).length / p.gaps.length
    assert.ok(late < 0.02, `${(late * 100).toFixed(1)}% מהעדכונים איחרו`)
  }
  assert.deepEqual(rest[0].phases.filter(p => p !== 'lobby0'), host.phases.filter(p => p !== 'lobby0'))
  const g = host.gaps.sort((a, b) => a - b)
  console.log(`   עדכונים: חציון ${g[g.length >> 1].toFixed(0)} אלפיות, 99% עד ${g[Math.floor(g.length * 0.99)].toFixed(0)}. שלבים: ${host.phases.join(' ')}`)
  phones.forEach(p => p.ws.close())
  slow.close(); server.close()
})

test('הוגנות: מי שהגיב מהר יותר מנצח גם כשהאינטרנט שלו איטי, ושקר בזמן לא עוזר', { concurrency: true }, async () => {
  const server = await startServer(0)
  const slow = await slowProxy(server.port, 150, 40)
  const near = new Phone(server.port), far = new Phone(slow.port), liar = new Phone(server.port)
  await Promise.all([near.open(), far.open(), liar.open()])
  near.send({ t: 'create', look: look(0) })
  await near.until(() => !!near.room, 3000)
  far.send({ t: 'join', code: near.room.code, look: look(1) })
  liar.send({ t: 'join', code: near.room.code, look: look(2) })
  await near.until(() => near.room.players.length === 3, 3000)
  await sleep(4500)          // the server measures the connection every 2 seconds
  near.send({ t: 'set', rounds: 5, mode: 'pick', picks: [28, 28, 28, 28, 28] })
  far.send({ t: 'ready', on: true }); liar.send({ t: 'ready', on: true })
  await near.until(() => near.room.players.filter(p => p.ready).length === 2 && near.room.picks.length === 5, 3000)
  near.send({ t: 'start' })
  const plan = (p: Phone, react: number, claim?: number) => {
    let turn = 0
    p.onSnap = v => {
      if (v.sign?.k !== 'star' || v.turn === turn) return
      turn = v.turn
      const at = v.sign.at + react
      setTimeout(() => { p.tap(true, v.sign.at + (claim ?? react)); p.tap(false) }, at - p.now())
    }
  }
  plan(near, 270)
  plan(far, 240)
  plan(liar, 700, 100)       // really pressed after 700 ms, claims 100
  const seen: any[] = []
  const old = near.onSnap
  near.onSnap = v => { old(v); if (v.best) seen[v.turn] = v }
  await near.until(() => near.room.phase === 'results', 80_000)
  const rows = seen.filter(Boolean)
  assert.equal(rows.length, 5)
  for (const v of rows) {
    const ms = [near, far, liar].map(p => v.res[p.id].ms)
    console.log('   קרוב 270 → ' + ms[0] + ', רחוק 240 → ' + ms[1] + ', שקרן 700 → ' + ms[2])
    assert.equal(v.best, far.id)
    assert.ok(Math.abs(ms[0] - 270) < 25 && Math.abs(ms[1] - 240) < 45, ms.join())
    assert.ok(ms[2] > 550)
  }
  assert.equal(near.room.gained[far.id], 4)
  ;[near, far, liar].forEach(p => p.ws.close())
  slow.close(); server.close()
})
