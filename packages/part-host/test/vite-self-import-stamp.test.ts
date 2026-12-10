/**
 * React Fast Refresh makes every module import itself (`import * as __vite_react_currentExports
 * from "<own url>"`), and Vite stamps that import with the module's newest hot timestamp, not the
 * timestamp of the request being served. When a generated page is rewritten while the browser still
 * fetches an older version, the older version imports the newer one: the newer one runs first, the
 * older one last, and its components win the refresh, so the preview stays on the old page. The dev
 * server pins the self-import to the request's own timestamp.
 */
import type { IncomingMessage, ServerResponse } from 'node:http'
import { describe, expect, it } from 'vitest'
import {
  attachSelfImportStampMiddleware,
  HotVersions,
  pinSelfImportStamp
} from '../src/vite/self-import-stamp.ts'
import type { IViteDevServerLike } from '../src/vite/spa.ts'

/** Served module whose self-import Vite stamped with a newer timestamp (200) than its URL (100). */
const STALE_SELF_IMPORT = [
  'import { createHotContext } from "/__preview/@vite/client";',
  'import { jsx } from "/__preview/node_modules/.vite/deps/react_jsx-dev-runtime.js?v=1";',
  'import * as __vite_react_currentExports from "/__preview/.gen/pages/orders.tsx?t=200";',
  'import { Other } from "/__preview/.gen/pages/other.tsx?t=300";'
].join('\n')

/** Middleware registered on a stand-in server with base `/__preview/`, serving `versions`. */
function middlewareFor(
  versions: HotVersions
): (req: IncomingMessage, res: ServerResponse, next: () => void) => void {
  /** Middleware the helper registers. */
  let middleware:
    | ((req: IncomingMessage, res: ServerResponse, next: () => void) => void)
    | undefined
  const server = {
    config: { base: '/__preview/' },
    middlewares: { use: (fn: typeof middleware) => (middleware = fn) }
  } as unknown as IViteDevServerLike
  attachSelfImportStampMiddleware(server, versions)
  return middleware!
}

/** Referrer of a hot update fetch: Vite's HMR client. */
const HMR_CLIENT = 'http://localhost:5173/__preview/@vite/client'

/**
 * Body and `Content-Length` a response for `url`, requested from `referer`, ends with when Vite
 * serves `served`.
 */
function serve(
  middleware: (req: IncomingMessage, res: ServerResponse, next: () => void) => void,
  url: string,
  served: string,
  referer?: string
): { length?: string; body?: string } {
  /** Headers and body the response ends with. */
  const sent: { length?: string; body?: string } = {}
  const res = {
    setHeader: (name: string, value: string) => {
      if (name.toLowerCase() === 'content-length') sent.length = value
    },
    end: (chunk: string) => {
      sent.body = chunk
    }
  } as unknown as ServerResponse
  middleware({ url, headers: { referer } } as unknown as IncomingMessage, res, () => {
    res.setHeader('Content-Length', String(Buffer.byteLength(served)))
    res.end(served)
  })
  return sent
}

describe('self-import stamp', () => {
  it('pins the self-import to the timestamp of the served version', () => {
    const code = pinSelfImportStamp(STALE_SELF_IMPORT, '/__preview/.gen/pages/orders.tsx?t=100')
    expect(code).toContain('from "/__preview/.gen/pages/orders.tsx?t=100"')
    expect(code).not.toContain('orders.tsx?t=200')
  })

  it('pins it when Vite already stripped its base from the request URL', () => {
    const code = pinSelfImportStamp(STALE_SELF_IMPORT, '/.gen/pages/orders.tsx?t=100')
    expect(code).toContain('from "/__preview/.gen/pages/orders.tsx?t=100"')
  })

  it('leaves imports of other modules and unstamped requests alone', () => {
    const code = pinSelfImportStamp(STALE_SELF_IMPORT, '/__preview/.gen/pages/orders.tsx?t=100')
    expect(code).toContain('other.tsx?t=300')
    expect(code).toContain('react_jsx-dev-runtime.js?v=1')
    expect(pinSelfImportStamp(STALE_SELF_IMPORT, '/__preview/.gen/pages/orders.tsx')).toBe(
      STALE_SELF_IMPORT
    )
  })

  it('rewrites the served body and its length through the dev middleware', () => {
    /** Response sent for an older version. */
    const sent = serve(
      middlewareFor(new HotVersions()),
      '/__preview/.gen/pages/orders.tsx?t=100',
      STALE_SELF_IMPORT
    )
    expect(sent.body).toContain('orders.tsx?t=100"')
    expect(sent.length).toBe(String(Buffer.byteLength(sent.body ?? '')))
  })

  it('serves the kept code of a pushed version instead of the current code', () => {
    /** Versions the host kept. */
    const versions = new HotVersions()
    versions.record('/.gen/pages/orders.tsx', 100, 'export const title = "Older"')
    /** Middleware serving them. */
    const middleware = middlewareFor(versions)
    /** Response for the kept version, requested with and without the base. */
    const kept = serve(
      middleware,
      '/__preview/.gen/pages/orders.tsx?t=100',
      'export const title = "Newer"',
      HMR_CLIENT
    )
    expect(kept.body).toBe('export const title = "Older"')
    expect(kept.length).toBe(String(Buffer.byteLength(kept.body ?? '')))
    expect(serve(middleware, '/.gen/pages/orders.tsx?t=100', 'x', HMR_CLIENT).body).toBe(
      'export const title = "Older"'
    )
    // A version that was not kept is served as Vite serves it now.
    expect(
      serve(middleware, '/__preview/.gen/pages/orders.tsx?t=101', 'current', HMR_CLIENT).body
    ).toBe('current')
    // An importer naming the kept stamp, as after a reload, gets the module as Vite serves it now.
    expect(
      serve(
        middleware,
        '/__preview/.gen/pages/orders.tsx?t=100',
        'current',
        'http://localhost:5173/__preview/.gen/app.tsx'
      ).body
    ).toBe('current')
  })
})
