/**
 * Per-project, per-user local dev-server session registry (`@migaia/part-catalog`).
 *
 * Allows `partom dev` in a linked local folder to register its dev server origin and send periodic
 * heartbeats so Console can display `"Local · running"` and Editor can switch between `"Local"` and
 * `"Cloud"` per project and user (never a global flag).
 */
import type { ICatalogKv } from './store.ts'

/** Default dev-session heartbeat TTL in milliseconds (90 seconds). */
export const DEFAULT_DEV_SESSION_TTL_MS = 90_000

/** One active per-project, per-user local dev-server registration. */
export type IDevSessionRecord = {
  readonly userId: string
  readonly origin: string
  readonly folderPath: string
  readonly pid: number
  readonly lastHeartbeatMs: number
  readonly expiresAtMs: number
  readonly reachable?: boolean
}

/** Actively probes `<origin>/__part/graph` on loopback with a short timeout to verify liveness. */
export async function probeDevOrigin(
  origin: string,
  timeoutMs = 800,
  fetchImpl: typeof fetch = fetch
): Promise<boolean> {
  let parsed: URL
  try {
    parsed = new URL(origin)
  } catch {
    return false
  }
  const isLoopback =
    (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
    (parsed.hostname === '127.0.0.1' ||
      parsed.hostname === 'localhost' ||
      parsed.hostname === '[::1]')
  if (!isLoopback) return false
  try {
    const res = await fetchImpl(`${parsed.origin}/__part/graph`, {
      method: 'GET',
      signal: AbortSignal.timeout(timeoutMs)
    })
    return res.ok
  } catch {
    return false
  }
}

/** Input payload for registering or refreshing a dev session. */
export type IDevSessionRegisterInput = {
  readonly userId: string
  readonly origin: string
  readonly folderPath: string
  readonly pid: number
  readonly ttlMs?: number
}

/** Storage prefix for dev sessions inside a project scope. */
function devSessionPrefix(projectPrefix: string): string {
  return `${projectPrefix}dev-session/`
}

/** Storage key for one user's dev session inside a project scope. */
function devSessionKey(projectPrefix: string, userId: string): string {
  return `${devSessionPrefix(projectPrefix)}${encodeURIComponent(userId)}`
}

/** Manages per-project, per-user local dev-server registrations with TTL expiry in `ICatalogKv`. */
export class DevSessionService {
  /** Registers or refreshes one user's local dev-server session for a project. */
  async register(
    kv: ICatalogKv,
    projectPrefix: string,
    input: IDevSessionRegisterInput,
    nowMs: number
  ): Promise<IDevSessionRecord> {
    /** Effective TTL clamped to a safe positive bound (5s..10m). */
    const ttlMs = Math.min(Math.max(input.ttlMs ?? DEFAULT_DEV_SESSION_TTL_MS, 5_000), 600_000)
    /** Persisted dev-session record. */
    const record: IDevSessionRecord = {
      userId: input.userId,
      origin: input.origin,
      folderPath: input.folderPath,
      pid: input.pid,
      lastHeartbeatMs: nowMs,
      expiresAtMs: nowMs + ttlMs
    }
    await kv.put(devSessionKey(projectPrefix, input.userId), record)
    return record
  }

  /**
   * Refreshes heartbeat timestamp and TTL for an existing dev session, returning `undefined` if
   * absent.
   */
  async heartbeat(
    kv: ICatalogKv,
    projectPrefix: string,
    userId: string,
    nowMs: number,
    ttlMs = DEFAULT_DEV_SESSION_TTL_MS
  ): Promise<IDevSessionRecord | undefined> {
    /** Storage key for this user's session. */
    const key = devSessionKey(projectPrefix, userId)
    /** Existing session record, if any. */
    const existing = await kv.json<IDevSessionRecord>(key)
    if (existing === undefined) return undefined
    const clampedTtl = Math.min(Math.max(ttlMs, 5_000), 600_000)
    /** Refreshed record. */
    const updated: IDevSessionRecord = {
      ...existing,
      lastHeartbeatMs: nowMs,
      expiresAtMs: nowMs + clampedTtl
    }
    await kv.put(key, updated)
    return updated
  }

  /** Removes one user's local dev-server session for a project. */
  async remove(kv: ICatalogKv, projectPrefix: string, userId: string): Promise<boolean> {
    const key = devSessionKey(projectPrefix, userId)
    const existing = await kv.json<IDevSessionRecord>(key)
    if (existing === undefined) return false
    await kv.remove(key)
    return true
  }

  /** Lists all non-expired dev sessions for a project in O(n), probing loopback liveness. */
  async list(
    kv: ICatalogKv,
    projectPrefix: string,
    nowMs: number,
    options?: {
      readonly probe?: boolean
      readonly timeoutMs?: number
      readonly fetchImpl?: typeof fetch
    }
  ): Promise<readonly IDevSessionRecord[]> {
    /** Raw session entries under this project. */
    const entries = await kv.scan<IDevSessionRecord>(devSessionPrefix(projectPrefix))
    /** Active (unexpired) sessions. */
    const active: IDevSessionRecord[] = []
    for (const entry of entries) {
      if (entry.value.expiresAtMs > nowMs) active.push(entry.value)
    }
    if (options?.probe === false || active.length === 0) return active
    return Promise.all(
      active.map(async (session) => ({
        ...session,
        reachable: await probeDevOrigin(
          session.origin,
          options?.timeoutMs ?? 800,
          options?.fetchImpl ?? fetch
        )
      }))
    )
  }
}
