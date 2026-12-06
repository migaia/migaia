/**
 * Local folder linkage controller (`@migaia/partom-cli`): registers a project's local dev server
 * with `part-service`, sends periodic heartbeats, pushes debounced local edits with revision
 * checks, and pulls cloud edits under `--watch` — stopping cleanly on any conflict without
 * overwriting files.
 */
import { existsSync, watch, type FSWatcher } from 'node:fs'
import { TsHeader } from '@migaia/part-contract'
import { join, resolve } from 'node:path'
import { syncPull, syncPush, type ISyncTransport } from './index.ts'

/** Catalog project coordinates for dev-session registration. */
export type IDevSessionProjectRef = {
  readonly tenant: string
  readonly workspace: string
  readonly project: string
}

/** Dev-session registration payload sent to `POST /t/:t/w/:w/p/:p/dev-sessions`. */
export type IDevSessionRegistration = {
  readonly origin: string
  readonly folderPath: string
  readonly pid: number
  readonly ttlMs?: number
}

/** Outcome of one non-destructive watch sync step (`pushOnce` or `pullOnce`). */
export type ISyncWatchStepResult =
  | { readonly ok: true; readonly changed: boolean; readonly rev?: number }
  | {
      readonly ok: false
      readonly stopped: true
      readonly reason: 'conflict' | 'error'
      readonly conflicts: readonly string[]
      readonly message?: string
    }

/** Directories watched for local metadata/part/plugin changes during `partom dev --sync`. */
const WATCH_DIRS: readonly string[] = [
  'models',
  'stores',
  'derives',
  'contexts',
  'resources',
  'effects',
  'hooks',
  'helpers',
  'parts',
  'layouts',
  'fragments',
  'pages',
  'themes',
  'errors',
  'messages',
  'plugins',
  'policies'
]

/** Builds the catalog dev-sessions endpoint URL for `ref`. */
function devSessionUrl(serviceUrl: string, ref: IDevSessionProjectRef): string {
  const base = serviceUrl.replace(/\/+$/, '')
  return `${base}/t/${encodeURIComponent(ref.tenant)}/w/${encodeURIComponent(ref.workspace)}/p/${encodeURIComponent(ref.project)}/dev-sessions`
}

/** Registers or refreshes a local dev server session with `part-service`. */
export async function registerDevSession(
  serviceUrl: string,
  ref: IDevSessionProjectRef,
  token: string | undefined,
  payload: IDevSessionRegistration & { readonly heartbeat?: boolean },
  fetchImpl: typeof fetch = fetch
): Promise<{ readonly ok: boolean; readonly status: number }> {
  const headers: Record<string, string> = { 'content-type': 'application/json' }
  if (token !== undefined && token.length > 0) headers[TsHeader.authorization] = `Bearer ${token}`
  const res = await fetchImpl(devSessionUrl(serviceUrl, ref), {
    method: 'POST',
    headers,
    body: JSON.stringify(payload)
  })
  return { ok: res.ok, status: res.status }
}

/** Unregisters the local dev server session from `part-service`. */
export async function unregisterDevSession(
  serviceUrl: string,
  ref: IDevSessionProjectRef,
  token: string | undefined,
  fetchImpl: typeof fetch = fetch
): Promise<{ readonly ok: boolean; readonly status: number }> {
  const headers: Record<string, string> = {}
  if (token !== undefined && token.length > 0) headers[TsHeader.authorization] = `Bearer ${token}`
  const res = await fetchImpl(devSessionUrl(serviceUrl, ref), {
    method: 'DELETE',
    headers
  })
  return { ok: res.ok, status: res.status }
}

/** Options for `LocalLinkSyncController`. */
export type ILocalLinkSyncOptions = {
  readonly cwd: string
  readonly transport: ISyncTransport
  readonly serviceUrl?: string
  readonly ref?: IDevSessionProjectRef
  readonly token?: string
  readonly origin?: string
  readonly pid?: number
  readonly heartbeatMs?: number
  readonly debounceMs?: number
  readonly pollMs?: number
  readonly fetchImpl?: typeof fetch
  readonly onConflictStop?: (result: ISyncWatchStepResult) => void
  readonly onError?: (
    stage: 'register' | 'heartbeat' | 'unregister' | 'sync',
    message: string
  ) => void
}

/**
 * Coordinates local-folder dev-session heartbeats and non-destructive push/pull watch loops. Stops
 * immediately on any revision or 3-way conflict instead of overwriting user edits.
 */
export class LocalLinkSyncController {
  /** Immutable controller configuration. */
  readonly #opts: ILocalLinkSyncOptions
  /** Active filesystem watchers closed on `stop()`. */
  readonly #watchers: FSWatcher[] = []
  /** Heartbeat timer handle. */
  #heartbeatTimer: ReturnType<typeof setInterval> | undefined
  /** Pull-watch polling timer handle. */
  #pollTimer: ReturnType<typeof setInterval> | undefined
  /** Pending debounce timer for local file changes. */
  #debounceTimer: ReturnType<typeof setTimeout> | undefined
  /** Whether the controller has stopped (manually or due to conflict). */
  #stopped = false

  /** Creates a local link sync controller for `opts.cwd`. */
  constructor(opts: ILocalLinkSyncOptions) {
    this.#opts = opts
  }

  /** Whether the controller has stopped. */
  get stopped(): boolean {
    return this.#stopped
  }

  /** Reports a non-fatal or fatal dev-link error without silently swallowing it. */
  #reportError(stage: 'register' | 'heartbeat' | 'unregister' | 'sync', message: string): void {
    if (this.#opts.onError !== undefined) {
      this.#opts.onError(stage, message)
    } else {
      console.error(JSON.stringify({ ok: false, stage, error: message }))
    }
  }

  /** Registers the dev session and starts periodic heartbeats when catalog coordinates are set. */
  async startHeartbeat(): Promise<void> {
    if (this.#opts.serviceUrl === undefined || this.#opts.ref === undefined) return
    const payload: IDevSessionRegistration = {
      origin: this.#opts.origin ?? 'http://127.0.0.1:5173',
      folderPath: resolve(this.#opts.cwd),
      pid: this.#opts.pid ?? process.pid
    }
    try {
      const reg = await registerDevSession(
        this.#opts.serviceUrl,
        this.#opts.ref,
        this.#opts.token,
        payload,
        this.#opts.fetchImpl
      )
      if (!reg.ok) {
        this.#reportError('register', `POST /dev-sessions returned HTTP ${reg.status}`)
      }
    } catch (error) {
      this.#reportError('register', error instanceof Error ? error.message : String(error))
    }
    const intervalMs = this.#opts.heartbeatMs ?? 30_000
    this.#heartbeatTimer = setInterval(() => {
      if (this.#stopped || this.#opts.serviceUrl === undefined || this.#opts.ref === undefined) {
        return
      }
      void registerDevSession(
        this.#opts.serviceUrl,
        this.#opts.ref,
        this.#opts.token,
        { ...payload, heartbeat: true },
        this.#opts.fetchImpl
      ).then(
        (res) => {
          if (!res.ok) {
            this.#reportError(
              'heartbeat',
              `POST /dev-sessions heartbeat returned HTTP ${res.status}`
            )
          }
        },
        (error: unknown) => {
          this.#reportError('heartbeat', error instanceof Error ? error.message : String(error))
        }
      )
    }, intervalMs)
  }

  /**
   * Executes one non-destructive `syncPush` pass; stops cleanly with a conflict report if the
   * catalog rejects the revision or detects a conflict (never force-overwrites).
   */
  async pushOnce(): Promise<ISyncWatchStepResult> {
    if (this.#stopped) {
      return { ok: false, stopped: true, reason: 'conflict', conflicts: [] }
    }
    const result = await syncPush({ cwd: this.#opts.cwd, transport: this.#opts.transport })
    if (!result.ok) {
      const stopResult: ISyncWatchStepResult = {
        ok: false,
        stopped: true,
        reason: result.reason === 'conflict' ? 'conflict' : 'error',
        conflicts: result.reason === 'conflict' ? [...result.conflicts] : [],
        message:
          result.reason === 'conflict'
            ? `revision conflict at rev ${result.currentRev}`
            : `check failed with ${result.findings.length} finding(s)`
      }
      await this.stop()
      this.#opts.onConflictStop?.(stopResult)
      return stopResult
    }
    return { ok: true, changed: result.changed.length > 0, rev: result.rev }
  }

  /**
   * Executes one non-destructive `syncPull` pass; stops cleanly with a conflict report if local
   * edits conflict with cloud edits (never overwrites local files).
   */
  async pullOnce(): Promise<ISyncWatchStepResult> {
    if (this.#stopped) {
      return { ok: false, stopped: true, reason: 'conflict', conflicts: [] }
    }
    const result = await syncPull({ cwd: this.#opts.cwd, transport: this.#opts.transport })
    if (result.conflicts.length > 0) {
      const stopResult: ISyncWatchStepResult = {
        ok: false,
        stopped: true,
        reason: 'conflict',
        conflicts: [...result.conflicts],
        message: `Conflict detected on ${result.conflicts.length} file(s); stopped without overwriting`
      }
      await this.stop()
      this.#opts.onConflictStop?.(stopResult)
      return stopResult
    }
    return {
      ok: true,
      changed: result.updated.length + result.merged.length + result.deleted.length > 0,
      rev: result.rev
    }
  }

  /** Starts watching governed metadata/part/plugin directories and pushes debounced edits. */
  startPushWatch(): void {
    const absRoot = resolve(this.#opts.cwd)
    const debounceMs = this.#opts.debounceMs ?? 250
    for (const dir of WATCH_DIRS) {
      const full = join(absRoot, dir)
      if (!existsSync(full)) continue
      const watcher = watch(full, { recursive: true }, () => {
        if (this.#stopped) return
        if (this.#debounceTimer !== undefined) clearTimeout(this.#debounceTimer)
        this.#debounceTimer = setTimeout(() => {
          void this.pushOnce()
        }, debounceMs)
      })
      this.#watchers.push(watcher)
    }
  }

  /** Starts polling cloud edits under `partom pull --watch`, stopping cleanly on any conflict. */
  startPullWatch(): void {
    const pollMs = this.#opts.pollMs ?? 2_000
    this.#pollTimer = setInterval(() => {
      if (this.#stopped) return
      void this.pullOnce()
    }, pollMs)
  }

  /** Stops all timers/watchers and unregisters the dev session from `part-service`. */
  async stop(): Promise<void> {
    if (this.#stopped) return
    this.#stopped = true
    if (this.#heartbeatTimer !== undefined) clearInterval(this.#heartbeatTimer)
    if (this.#pollTimer !== undefined) clearInterval(this.#pollTimer)
    if (this.#debounceTimer !== undefined) clearTimeout(this.#debounceTimer)
    for (const watcher of this.#watchers.splice(0)) watcher.close()
    if (this.#opts.serviceUrl !== undefined && this.#opts.ref !== undefined) {
      try {
        const res = await unregisterDevSession(
          this.#opts.serviceUrl,
          this.#opts.ref,
          this.#opts.token,
          this.#opts.fetchImpl
        )
        if (!res.ok) {
          this.#reportError('unregister', `DELETE /dev-sessions returned HTTP ${res.status}`)
        }
      } catch (error) {
        this.#reportError('unregister', error instanceof Error ? error.message : String(error))
      }
    }
  }
}
