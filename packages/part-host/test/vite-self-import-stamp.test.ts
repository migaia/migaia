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
    /** Middleware the helper registers. */
    let middleware:
      | ((req: IncomingMessage, res: ServerResponse, next: () => void) => void)
      | undefined
    const server = {
      middlewares: { use: (fn: typeof middleware) => (middleware = fn) }
    } as unknown as IViteDevServerLike
    attachSelfImportStampMiddleware(server)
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
    const req = { url: '/__preview/.gen/pages/orders.tsx?t=100' } as IncomingMessage
    middleware?.(req, res, () => {
      res.setHeader('Content-Length', String(Buffer.byteLength(STALE_SELF_IMPORT)))
      res.end(STALE_SELF_IMPORT)
    })
    expect(sent.body).toContain('orders.tsx?t=100"')
    expect(sent.length).toBe(String(Buffer.byteLength(sent.body ?? '')))
  })
})
