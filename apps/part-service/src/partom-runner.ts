/**
 * Isolated `partom` CLI child runner and scoped temporary request directory helpers used by
 * `apps/part-service` (OpenAPI resource imports, etc.).
 */
import { mkdirSync, mkdtempSync, rmdirSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { LIMITS, Time } from './service-rules.ts'

/** Maximum milliseconds a `partom` CLI child may run before termination. */
const PARTOM_CHILD_TIMEOUT_MS = LIMITS.build.checkLongest * Time.second

/** Outcome of one `partom` child: its stdout, stderr, exit code, and whether it was stopped. */
export type IChildRun = {
  readonly stdout: string
  readonly stderr: string
  readonly code: number
  readonly stopped: boolean
}

/** Command that runs `partom`: `bun <partom-cli>/src/cli.ts`, resolved from this app's packages. */
export function partomCommand(): string[] {
  /** Package manifest of the CLI. */
  const manifest = Bun.resolveSync('@migaia/partom-cli/package.json', import.meta.dirname)
  return [process.execPath, join(dirname(manifest), 'src', 'cli.ts')]
}

/**
 * Runs one `partom` child in `cwd` with only `PATH` in its environment. The child is killed after
 * 60 seconds or when `signal` aborts; a killed child reports `stopped`.
 */
export async function runPartom(
  args: readonly string[],
  cwd: string,
  signal?: AbortSignal
): Promise<IChildRun> {
  /** Child process; Bun kills it at the timeout or when the signal aborts. */
  const child = Bun.spawn([...partomCommand(), ...args], {
    cwd,
    env: { PATH: process.env.PATH ?? '' },
    stdout: 'pipe',
    stderr: 'pipe',
    timeout: PARTOM_CHILD_TIMEOUT_MS,
    ...(signal === undefined ? {} : { signal })
  })
  /** Drain stdout, stderr and exit concurrently so large stderr never deadlocks on pipe buffers. */
  const [stdout, stderr, code] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited
  ])
  return { stdout, stderr, code, stopped: child.signalCode !== null }
}

/** A request directory under `<project>/.partom-tmp/<kind>/`, removed by `dropRequestDir`. */
export function requestDir(projectDir: string, kind: string): string {
  /** Parent directory for this request kind. */
  const parent = join(projectDir, '.partom-tmp', kind)
  mkdirSync(parent, { recursive: true })
  return mkdtempSync(join(parent, 'request-'))
}

/** Removes a temporary parent directory when no other request still uses it. */
function removeIfEmpty(path: string): void {
  try {
    rmdirSync(path)
  } catch (error) {
    /** Errno code of the failure. */
    const code = (error as { code?: unknown }).code
    if (code !== 'ENOTEMPTY' && code !== 'ENOENT') throw error
  }
}

/** Removes a request directory and its empty parents. */
export function dropRequestDir(dir: string): void {
  rmSync(dir, { recursive: true, force: true })
  removeIfEmpty(dirname(dir))
  removeIfEmpty(dirname(dirname(dir)))
}
