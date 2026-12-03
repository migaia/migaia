import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'

vi.mock('../src/codegen/dev-server.ts', () => ({
  startLocalProjectDevServer: async () => ({
    origin: 'http://127.0.0.1:9',
    port: 9,
    projectId: 'acme/ready-order',
    close: async () => {}
  })
}))

const { devCommand } = await import('../src/codegen/command.ts')

/** Temporary project directories removed after each test. */
const temps: string[] = []

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** Writes a project directory whose manifest links it to a catalog project. */
function writeLinkedProject(): string {
  /** Linked project directory. */
  const dir = mkdtempSync(join(tmpdir(), 'partom-ready-order-'))
  temps.push(dir)
  writeFileSync(
    join(dir, 'part.project.json'),
    JSON.stringify({ org: 'acme', workspace: 'ws', project: 'ready-order' })
  )
  return dir
}

/** True once a `dev-server-ready` line has been printed. */
function readyPrinted(log: { readonly mock: { readonly calls: readonly unknown[][] } }): boolean {
  return log.mock.calls.some((call) => String(call[0]).includes('"dev-server-ready"'))
}

it('prints dev-server-ready only after the catalog stored the dev session', async () => {
  const dir = writeLinkedProject()
  /** Releases the pending dev-session registration. */
  const registration = Promise.withResolvers<void>()
  /** Requests the command sent, as `METHOD url`. */
  const requests: string[] = []
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    requests.push(`${init?.method ?? 'GET'} ${url}`)
    if (init?.method === 'POST') await registration.promise
    return new Response('{}', { status: 200 })
  })
  const log = vi.spyOn(console, 'log').mockImplementation(() => {})
  void devCommand({
    positional: ['dev'],
    flags: new Map<string, string | true>([
      ['--watch', true],
      ['--no-sync', true],
      ['--root', dir],
      ['--port', '0'],
      ['--service', 'http://catalog.test']
    ])
  })
  await vi.waitFor(() => expect(requests.some((r) => r.startsWith('POST '))).toBe(true))
  // The catalog has not answered yet: a reader told "ready" now would find no session.
  expect(readyPrinted(log)).toBe(false)
  registration.resolve()
  await vi.waitFor(() => expect(readyPrinted(log)).toBe(true))
  process.emit('SIGTERM')
})
