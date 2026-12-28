import { randomInt } from 'node:crypto'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { extname, join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { WebSocketServer, type WebSocket } from 'ws'
import { parse, type ServerMsg } from '../shared/protocol.ts'
import { Room, type Player } from './room.ts'

const DIST = fileURLToPath(new URL('../dist', import.meta.url))
const MAX_ROOMS = 300
const MSG_PER_SEC = 40
const BAD_CODES = 12        // wrong room codes before we hang up, so nobody can scan for rooms
const PING_MS = 2000
const SILENT_MS = 12_000
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.png': 'image/png',
}

/** Loads the built client once. Only files that exist here can ever be served. */
function loadFiles() {
  const files = new Map<string, { body: Buffer; type: string }>()
  if (existsSync(DIST)) for (const f of readdirSync(DIST, { recursive: true, withFileTypes: true })) {
    if (!f.isFile()) continue
    const path = join(f.parentPath, f.name)
    files.set('/' + relative(DIST, path).split(sep).join('/'), { body: readFileSync(path), type: TYPES[extname(f.name)] ?? 'application/octet-stream' })
  }
  return files
}

export async function startServer(port: number) {
  const files = loadFiles()
  const rooms = new Map<string, Room>()
  const clock = () => performance.now()

  const http = createServer((req, res) => {
    const path = (req.url ?? '/').split('?')[0]
    if (path === '/healthz') { res.end('ok'); return }
    const file = files.get(path === '/' ? '/index.html' : path)
    if (!file) { res.writeHead(404).end(); return }
    res.writeHead(200, {
      'content-type': file.type,
      'cache-control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
      'x-content-type-options': 'nosniff',
    }).end(file.body)
  })

  const wss = new WebSocketServer({ server: http, path: '/ws', maxPayload: 1024 })
  wss.on('connection', ws => connect(ws))

  function newRoom(): Room | null {
    if (rooms.size >= MAX_ROOMS) return null
    let code: string
    do code = String(randomInt(10_000)).padStart(4, '0'); while (rooms.has(code))
    const room = new Room(code)
    rooms.set(code, room)
    return room
  }

  /** One broken room must not take the other rooms down with it. */
  function guard(room: Room, run: () => void) {
    try { run() } catch (e) {
      console.error(`room ${room.code} crashed`, e)
      rooms.delete(room.code)
      for (const p of room.players) { p.send?.(JSON.stringify({ t: 'err', m: 'משהו השתבש בחדר. פתחו חדר חדש.', lost: true } satisfies ServerMsg)); p.send = null }
    }
  }

  function connect(ws: WebSocket) {
    let room: Room | null = null
    let player: Player | null = null
    let tokens = MSG_PER_SEC
    let tokensAt = clock()
    let badCodes = 0
    let heardAt = clock()
    let pingAt = 0
    const rtts: number[] = []
    const tell = (m: ServerMsg) => ws.send(JSON.stringify(m))
    // A phone that cannot keep up skips updates instead of falling further behind.
    const send = (raw: string) => { if (ws.readyState === ws.OPEN && ws.bufferedAmount < 100_000) ws.send(raw) }

    const heart = setInterval(() => {
      if (clock() - heardAt > SILENT_MS) return ws.terminate()
      pingAt = clock()
      ws.ping()
    }, PING_MS)
    ws.on('pong', () => {
      heardAt = clock()
      rtts.push(heardAt - pingAt)
      if (rtts.length > 5) rtts.shift()
      if (player) player.rtt = Math.max(...rtts)
    })

    function seat(r: Room, p: Player) {
      room = r
      player = p
      if (rtts.length) p.rtt = Math.max(...rtts)
      tell({ t: 'you', id: p.id, token: p.token, code: r.code })
      r.sync()
      r.snapshot(clock(), p)
    }

    ws.on('message', (data, binary) => {
      const now = clock()
      heardAt = now
      tokens = Math.min(MSG_PER_SEC * 1.5, tokens + (now - tokensAt) / 1000 * MSG_PER_SEC)
      tokensAt = now
      if (--tokens < 0) { if (tokens < -200) ws.terminate(); return }
      const m = binary ? null : parse(String(data))
      if (!m) return
      if (m.t === 'ping') return tell({ t: 'pong', c: m.c, s: now })

      // The seat may have been taken over by another tab.
      if (player && player.send !== send) player = room = null
      if (player && room) {
        const r = room, p = player
        guard(r, () => r.handle(p, m, now))
        if (m.t === 'leave') player = room = null
        return
      }
      if (m.t === 'create') {
        const r = newRoom()
        const p = r?.join(m.look, send, now)
        if (r && p && typeof p !== 'string') seat(r, p)
        else tell({ t: 'err', m: 'יש עכשיו יותר מדי חדרים פתוחים. נסו שוב בעוד כמה דקות.' })
      } else if (m.t === 'join') {
        const r = rooms.get(m.code)
        if (!r) {
          tell({ t: 'err', m: `אין חדר עם הקוד ${m.code}. בדקו את הקוד עם המארח.` })
          if (++badCodes >= BAD_CODES) ws.close()
          return
        }
        const p = r.join(m.look, send, now)
        if (typeof p === 'string') tell({ t: 'err', m: p })
        else seat(r, p)
      } else if (m.t === 'back') {
        const r = rooms.get(m.code)
        const p = r?.back(m.token, send, now)
        if (r && p) seat(r, p)
        else tell({ t: 'err', m: 'המקום שלך בחדר כבר נסגר.', lost: true })
      }
    })
    ws.on('close', () => {
      clearInterval(heart)
      if (player && room && player.send === send) room.drop(player, clock())
    })
    ws.on('error', () => ws.terminate())
  }

  // Faster than the 30 updates a second, so that each update leaves on time.
  const loop = setInterval(() => {
    const now = clock()
    for (const [code, room] of rooms) {
      guard(room, () => room.tick(now))
      if (room.dead(now)) rooms.delete(code)
    }
  }, 8)

  await new Promise<void>(ok => http.listen(port, ok))
  return {
    port: (http.address() as AddressInfo).port,
    rooms,
    close() { clearInterval(loop); for (const c of wss.clients) c.terminate(); http.close() },
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { port } = await startServer(Number(process.env.PORT) || 3000)
  console.log(`אצבעון עובד בכתובת http://localhost:${port}`)
}
