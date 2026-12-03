import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/** Failures the fake dev server raises; set per test before starting. */
const fake = vi.hoisted(() => ({
  /** Error thrown by the fake server start, or undefined to start successfully. */
  startError: undefined as Error | undefined,
  /** Error the started fake server raises from `close()`. */
  closeError: new Error('vite close failed'),
  /** `projectsRoot` the code under test passed to the server; it sits inside the bridge. */
  projectsRoot: undefined as string | undefined
}))

vi.mock('@migaia/part-host/vite', async (importOriginal) => {
  /** Real module; only the server start is replaced. */
  const actual = await importOriginal<Record<string, unknown>>()
  return {
    ...actual,
    startProjectViteDevServer: async (options: { readonly projectsRoot: string }) => {
      fake.projectsRoot = options.projectsRoot
      if (fake.startError !== undefined) throw fake.startError
      return {
        origin: 'http://127.0.0.1:9',
        port: 9,
        projectId: 'acme/rollback',
        server: {},
        refresh: async () => {},
        getSlotState: () => undefined,
        close: () => Promise.reject(fake.closeError)
      }
    }
  }
})

const { startLocalProjectDevServer } = await import('../src/codegen/dev-server.ts')
const { PartCliErrorCode } = await import('../src/error-code.ts')

/** Temporary project directories removed after each test. */
const temps: string[] = []

beforeEach(() => {
  fake.startError = undefined
  fake.projectsRoot = undefined
  vi.useFakeTimers({ toFake: ['setTimeout', 'Date'] })
  vi.stubGlobal('fetch', () => Promise.reject(new Error('connection refused')))
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** Writes a minimal project directory and returns its path. */
function writeProject(): string {
  /** Minimal project directory. */
  const projectDir = mkdtempSync(join(tmpdir(), 'partom-rollback-project-'))
  temps.push(projectDir)
  writeFileSync(
    join(projectDir, 'part.project.json'),
    JSON.stringify({ org: 'acme', project: 'rollback' })
  )
  return projectDir
}

/** Whether the bridge workspace created by the start under test still exists on disk. */
function bridgeExists(): boolean {
  expect(fake.projectsRoot).toBeDefined()
  return existsSync(dirname(fake.projectsRoot!))
}

describe('partom dev start rollback', () => {
  it('removes the bridge workspace and rethrows when the dev server cannot start', async () => {
    fake.startError = new Error('port in use')
    /** Rejection reason of the start. */
    const failure = await startLocalProjectDevServer({
      projectDir: writeProject(),
      allowedOrigins: []
    }).then(
      () => undefined,
      (error: unknown) => error
    )
    expect(failure).toBe(fake.startError)
    expect(bridgeExists()).toBe(false)
  })

  it('keeps the start failure primary, reports the close failure and removes the bridge', async () => {
    /** Minimal project directory. */
    const projectDir = writeProject()
    /** Captured `console.error` lines. */
    const reported: string[] = []
    vi.spyOn(console, 'error').mockImplementation((line: unknown) => {
      reported.push(String(line))
    })

    /** Pending start; health never answers, so it fails after the health deadline. */
    const pending = startLocalProjectDevServer({ projectDir, allowedOrigins: [] }).then(
      () => undefined,
      (error: unknown) => error
    )
    await vi.advanceTimersByTimeAsync(20_000)
    /** Rejection reason of the start. */
    const failure = await pending

    expect((failure as { code?: string }).code).toBe(PartCliErrorCode.devServerStartFailed)
    expect(reported.some((line) => line.includes('vite close failed'))).toBe(true)
    expect(bridgeExists()).toBe(false)
  })
})
