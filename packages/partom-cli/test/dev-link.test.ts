import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { LocalLinkSyncController } from '../src/sync/dev-link.ts'
import { hashBytesHex, type ISyncTransport } from '../src/sync/index.ts'

/** Temporary project roots cleaned up after each test. */
const temps: string[] = []

afterEach(() => {
  while (temps.length > 0) {
    const dir = temps.pop()
    if (dir !== undefined) rmSync(dir, { recursive: true, force: true })
  }
})

/** Creates a temp linked project directory with `part.project.json` and `.partom-sync/state.json`. */
function setupLinkedDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'partom-dev-link-'))
  temps.push(dir)
  writeFileSync(
    join(dir, 'part.project.json'),
    JSON.stringify({ org: 'org-acme', workspace: 'ws-main', project: 'orders-app' })
  )
  mkdirSync(join(dir, 'models'), { recursive: true })
  mkdirSync(join(dir, '.partom-sync'), { recursive: true })
  const baseBytes = Buffer.from(
    "import { defineModel } from '@migaia/part-host'\nexport default defineModel({ fields: { id: { type: 'string' } } })\n"
  )
  writeFileSync(join(dir, 'models', 'order.ts'), baseBytes)
  writeFileSync(
    join(dir, '.partom-sync', 'state.json'),
    JSON.stringify({
      rev: 1,
      files: { 'models/order.ts': { hash: hashBytesHex(baseBytes) } }
    })
  )
  return dir
}

describe('LocalLinkSyncController (dev-sessions & non-destructive conflict stop)', () => {
  it('registers dev session on startHeartbeat, stops cleanly on push revision conflict, and unregisters on stop', async () => {
    const dir = setupLinkedDir()
    // Edit locally with valid defineModel so syncPush reaches putTree and hits revision conflict
    const localSource =
      "import { defineModel } from '@migaia/part-host'\nexport default defineModel({ fields: { id: { type: 'string' }, total: { type: 'number' } } })\n"
    writeFileSync(join(dir, 'models', 'order.ts'), localSource)

    const calls: string[] = []
    const mockFetch: typeof fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push(`${init?.method ?? 'GET'} ${String(input)}`)
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'content-type': 'application/json' }
      })
    }) as typeof fetch

    const transport: ISyncTransport = {
      async getTree() {
        return { rev: 2, files: [], deleted: [] }
      },
      async getBlob() {
        return new Uint8Array()
      },
      async putTree() {
        return {
          ok: false,
          code: 'PROJECT_REVISION_CONFLICT',
          currentRev: 2,
          conflicts: ['models/order.ts']
        }
      }
    }

    const controller = new LocalLinkSyncController({
      cwd: dir,
      transport,
      serviceUrl: 'http://127.0.0.1:5173',
      ref: { tenant: 'org-acme', workspace: 'ws-main', project: 'orders-app' },
      token: 'tok-123',
      origin: 'http://127.0.0.1:5179',
      pid: 9999,
      heartbeatMs: 60_000,
      fetchImpl: mockFetch
    })

    await controller.startHeartbeat()
    expect(calls[0]).toBe(
      'POST http://127.0.0.1:5173/t/org-acme/w/ws-main/p/orders-app/dev-sessions'
    )

    const step = await controller.pushOnce()
    expect(step.ok).toBe(false)
    if (!step.ok) {
      expect(step.stopped).toBe(true)
      expect(step.reason).toBe('conflict')
    }
    expect(controller.stopped).toBe(true)
    expect(calls).toContain(
      'DELETE http://127.0.0.1:5173/t/org-acme/w/ws-main/p/orders-app/dev-sessions'
    )
    // Local file must NOT be overwritten
    expect(readFileSync(join(dir, 'models', 'order.ts'), 'utf8')).toBe(localSource)
  })

  it('stops cleanly on pullOnce when local edits conflict with cloud edits without overwriting local file', async () => {
    const dir = setupLinkedDir()
    writeFileSync(join(dir, 'models', 'order.ts'), 'export default { v: "local-edit" }\n')
    const remoteBytes = Buffer.from('export default { v: "cloud-edit" }\n')
    const remoteHash = hashBytesHex(remoteBytes)

    const transport: ISyncTransport = {
      async getTree() {
        return {
          rev: 2,
          files: [{ path: 'models/order.ts', hash: remoteHash, size: remoteBytes.length }],
          deleted: []
        }
      },
      async getBlob() {
        return new Uint8Array(remoteBytes)
      },
      async putTree() {
        return { ok: true, rev: 2, changed: [], deleted: [] }
      }
    }

    const controller = new LocalLinkSyncController({ cwd: dir, transport })
    const step = await controller.pullOnce()
    expect(step.ok).toBe(false)
    if (!step.ok) {
      expect(step.stopped).toBe(true)
      expect(step.reason).toBe('conflict')
      expect(step.conflicts).toEqual(['models/order.ts'])
    }
    expect(controller.stopped).toBe(true)
    // Local edits preserved intact
    expect(readFileSync(join(dir, 'models', 'order.ts'), 'utf8')).toBe(
      'export default { v: "local-edit" }\n'
    )
  })
})
