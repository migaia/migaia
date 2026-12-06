/**
 * The Demo ops notes WebSocket (`GET /demo/admin/ops/notes`): a valid `{ text }` from one client is
 * broadcast as the same `{ id, text, at }` to every client; an empty or oversized text gets `{
 * error: 'NOTE_INVALID' }` back on the sender only; an upgrade from an origin the Demo does not
 * trust is refused with 403; and a service with an open socket still stops on SIGTERM.
 */
import { once } from 'node:events'
import { connect } from 'node:net'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { removeData, startCatalog, type ICatalog } from './support.ts'

/** Console origin the dev service trusts. */
const CONSOLE = 'http://localhost:5176'
/** Dev service without Demo seeding. */
let dev: ICatalog

beforeAll(async () => {
  dev = await startCatalog(['--dev', '--no-seed-demo', '--allow-origin', CONSOLE])
}, 60_000)

afterAll(async () => {
  await dev?.stop()
  if (dev !== undefined) removeData(dev)
})

/** One open client socket and the messages it received, parsed. */
type IClient = {
  readonly socket: WebSocket
  readonly received: unknown[]
}

/** WebSocket address of the notes endpoint of `catalog`. */
function notesUrl(catalog: ICatalog): string {
  return `${catalog.url.replace(/^http/, 'ws')}/demo/admin/ops/notes`
}

/** Opens a notes socket on `catalog` and waits until it is open. */
async function openClient(catalog: ICatalog): Promise<IClient> {
  /** Client socket. */
  const socket = new WebSocket(notesUrl(catalog))
  /** Parsed messages. */
  const received: unknown[] = []
  socket.addEventListener('message', (event) => received.push(JSON.parse(String(event.data))))
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true })
    socket.addEventListener('error', reject, { once: true })
  })
  return { socket, received }
}

/** Waits until `client` received `count` messages, failing after two seconds. */
async function received(client: IClient, count: number): Promise<unknown[]> {
  /** Deadline. */
  const until = Date.now() + 2000
  while (client.received.length < count && Date.now() < until)
    await new Promise((resolve) => setTimeout(resolve, 20))
  return client.received
}

/** Status line of a raw WebSocket upgrade request to `catalog` sent with `origin`. */
async function upgradeStatus(catalog: ICatalog, origin: string): Promise<string> {
  /** Address of the service. */
  const address = new URL(catalog.url)
  /** Raw TCP connection. */
  const socket = connect(Number(address.port), address.hostname)
  socket.write(
    [
      'GET /demo/admin/ops/notes HTTP/1.1',
      `Host: ${address.host}`,
      'Upgrade: websocket',
      'Connection: Upgrade',
      'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==',
      'Sec-WebSocket-Version: 13',
      `Origin: ${origin}`,
      '',
      ''
    ].join('\r\n')
  )
  /** First chunk of the answer. */
  const [chunk] = (await once(socket, 'data')) as [Buffer]
  socket.destroy()
  return chunk.toString().split('\r\n')[0] ?? ''
}

describe('Demo ops notes', () => {
  it('broadcast one valid note to every client', async () => {
    /** Sender. */
    const a = await openClient(dev)
    /** Second listener. */
    const b = await openClient(dev)
    a.socket.send(JSON.stringify({ text: '  restock aurora  ' }))
    const [fromA] = await received(a, 1)
    const [fromB] = await received(b, 1)
    a.socket.close()
    b.socket.close()
    expect(fromA).toEqual({
      id: expect.any(String),
      text: 'restock aurora',
      at: expect.any(String)
    })
    expect(fromB).toEqual(fromA)
    expect(Number.isNaN(Date.parse((fromA as { at: string }).at))).toBe(false)
  })

  it('answer an invalid note to the sender only', async () => {
    /** Sender. */
    const a = await openClient(dev)
    /** Listener that must hear nothing. */
    const b = await openClient(dev)
    a.socket.send(JSON.stringify({ text: '   ' }))
    a.socket.send(JSON.stringify({ text: 'x'.repeat(501) }))
    a.socket.send('not json')
    expect(await received(a, 3)).toEqual([
      { error: 'NOTE_INVALID' },
      { error: 'NOTE_INVALID' },
      { error: 'NOTE_INVALID' }
    ])
    await new Promise((resolve) => setTimeout(resolve, 100))
    a.socket.close()
    b.socket.close()
    expect(b.received).toEqual([])
  })

  it('refuse an upgrade from an untrusted origin with 403 and accept a trusted one', async () => {
    expect(await upgradeStatus(dev, 'http://evil.example')).toMatch(/^HTTP\/1\.1 403/)
    expect(await upgradeStatus(dev, CONSOLE)).toMatch(/^HTTP\/1\.1 101/)
  })

  it('stop on SIGTERM while a socket is open', async () => {
    /** Service only for this case. */
    const own = await startCatalog(['--dev', '--no-seed-demo'])
    try {
      /** Open client. */
      const client = await openClient(own)
      own.child.kill('SIGTERM')
      /** Exit code, or `timeout` when the service hangs. */
      const exited = await Promise.race([
        new Promise((resolve) => own.child.once('exit', resolve)),
        new Promise((resolve) => setTimeout(resolve, 5000, 'timeout'))
      ])
      client.socket.close()
      expect(exited).not.toBe('timeout')
    } finally {
      own.child.kill('SIGKILL')
      removeData(own)
    }
  }, 20_000)
})
