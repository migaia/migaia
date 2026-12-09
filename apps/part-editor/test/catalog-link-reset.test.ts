import { afterEach, describe, expect, it } from 'vitest'
import { CatalogLink } from '../src/forward.ts'

/** Loopback listeners stopped after each test. */
const listeners: { stop(closeActive?: boolean): void }[] = []

afterEach(() => {
  for (const listener of listeners.splice(0)) listener.stop(true)
})

/** `auth.me` answer of a valid editor session. */
const ME_BODY = JSON.stringify({
  output: { editor: { tenant: 't', workspace: 'w', project: 'p' } }
})

/** HTTP/1.1 200 JSON answer carrying `ME_BODY`. */
const ME_OK = `HTTP/1.1 200 OK\r\ncontent-type: application/json\r\ncontent-length: ${ME_BODY.length}\r\nconnection: close\r\n\r\n${ME_BODY}`

/**
 * Starts a raw loopback catalog that resets the first `resets` connections as soon as a request
 * arrives (the transport failure seen under load), then answers `auth.me` normally.
 */
function startResettingCatalog(resets: number): string {
  /** Connections still to reset. */
  let left = resets
  /** Raw TCP listener on loopback. */
  const listener = Bun.listen({
    hostname: '127.0.0.1',
    port: 0,
    socket: {
      data(socket) {
        if (left > 0) {
          left -= 1
          socket.terminate()
        } else socket.end(ME_OK)
      }
    }
  })
  listeners.push(listener)
  return `http://127.0.0.1:${listener.port}`
}

describe('catalog link on a reset connection', () => {
  it('reads the session again when the catalog resets the connection once', async () => {
    /** Link bound to a catalog that resets the first connection. */
    const link = new CatalogLink(startResettingCatalog(1), 'editor-app-secret')
    /** Identity answer of the session. */
    const me = await link.command('auth.me', {}, 'sid-1', '127.0.0.1')
    expect(me.response.status).toBe(200)
    expect(me.body).toEqual(JSON.parse(ME_BODY))
  })

  it('still fails when the catalog keeps resetting', async () => {
    /** Link bound to a catalog that resets every connection. */
    const link = new CatalogLink(startResettingCatalog(10), 'editor-app-secret')
    await expect(link.command('auth.me', {}, 'sid-1', '127.0.0.1')).rejects.toThrow()
  })
})
