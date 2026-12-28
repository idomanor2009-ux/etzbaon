import net from 'node:net'

/** Sits between a phone and the server and delays everything, both ways, like a slow network. */
export async function slowProxy(target: number, ms: number, jitter = 0) {
  const server = net.createServer(a => {
    const b = net.connect(target, 'localhost')
    for (const [from, to] of [[a, b], [b, a]]) {
      // Whichever timer fires first sends the oldest piece, so the order never changes.
      const queue: (string | Buffer)[] = []
      from.on('data', chunk => {
        queue.push(chunk)
        setTimeout(() => { const next = queue.shift()!; if (to.writable) to.write(next) }, ms + Math.random() * jitter)
      })
      from.on('close', () => setTimeout(() => to.destroy(), ms + jitter + 20))
      from.on('error', () => to.destroy())
    }
  })
  await new Promise<void>(ok => server.listen(0, ok))
  return { port: (server.address() as net.AddressInfo).port, close: () => server.close() }
}
