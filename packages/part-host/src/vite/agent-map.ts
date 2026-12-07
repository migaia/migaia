/**
 * Two-way agent-map channel over Vite dev server HTTP middleware + Vite HMR custom event
 * (`@migaia/part-host/vite`):
 *
 * - `POST /__part/agent/event`: stores bounded recent MCP tool activity and broadcasts
 *   `tianshu:agent-map` via Vite's existing HMR channel (zero new WebSocket/SSE transport).
 * - `GET /__part/agent/activity?after=<seq>`: the stored calls after a cursor, for an editor that
 *   cannot receive this server's HMR events (local mode serves the editor from another origin).
 * - `POST /__part/agent/focus` & `GET /__part/agent/focus`: validates and stores the user's "point
 *   agent here" focus target, broadcasting updates on `tianshu:agent-map`.
 * - Project-local dev-server discovery file (`.part/dev-server.json`) with cleanup on close.
 */
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { dirname, join } from 'node:path'
import { createHostError, HostErrorCode } from '../error-code.ts'
import { resolveAddressOrThrow } from '../find.ts'
import type { IGraph } from '../graph-types.ts'
import type { IProject } from '../scan.ts'
import { hostErrorText } from '../text.ts'
import { readRequestBody, sendJson } from './http.ts'
import type { IViteDevServerLike } from './spa.ts'

/** Canonical Vite HMR custom event name shared between `part-host`, `partom-cli`, and `part-editor`. */
export const AGENT_MAP_HMR_EVENT = 'tianshu:agent-map' as const

/** Relative path inside a project root where the active dev server registers its discovery URL. */
export const DEV_SERVER_DISCOVERY_REL = '.part/dev-server.json' as const

/** Maximum number of recent agent activity events retained in memory per project. */
const MAX_TRAIL_EVENTS = 50

/** Activity kind reported by `partom mcp` tool calls. */
export type IAgentMapActivityKind = 'read' | 'edit' | 'check' | 'impact'

/** Agent-to-people activity payload broadcast on `tianshu:agent-map`. */
export type IAgentMapActivityEvent = {
  readonly channel: 'activity'
  readonly type: IAgentMapActivityKind
  readonly tool: string
  readonly addresses: readonly string[]
  readonly trace?: readonly string[]
  readonly impact?: readonly string[]
  readonly edited?: readonly string[]
  readonly detail?: string
  readonly ts: number
  /** Feed position of the call in its project, from 1; an editor reads the calls after a cursor. */
  readonly seq?: number
}

/** Agent calls after a cursor and the cursor to read from next (`GET /__part/agent/activity`). */
export type IAgentMapActivityPage = {
  readonly cursor: number
  readonly items: readonly IAgentMapActivityEvent[]
}

/** People-to-agent focus target stored on the dev server and returned by `graph_focus`. */
export type IAgentMapFocus = {
  readonly address: string
  readonly addresses: readonly string[]
  readonly note?: string
  readonly ts: number
}

/** Focus update payload broadcast on `tianshu:agent-map`. */
export type IAgentMapFocusEvent = {
  readonly channel: 'focus'
  readonly focus: IAgentMapFocus | null
}

/** Discriminated union of all payloads sent on the `tianshu:agent-map` Vite HMR custom event. */
export type IAgentMapHmrPayload = IAgentMapActivityEvent | IAgentMapFocusEvent

/** Broadcasts `payload` over Vite's existing HMR custom-event channel (`hot.send` or `ws.send`). */
function broadcastAgentMap(server: IViteDevServerLike, payload: IAgentMapHmrPayload): void {
  const srv = server as IViteDevServerLike & {
    readonly hot?: { send(event: string, data: unknown): void }
  }
  if (typeof srv.hot?.send === 'function') {
    srv.hot.send(AGENT_MAP_HMR_EVENT, payload)
    return
  }
  server.ws?.send({ type: 'custom', event: AGENT_MAP_HMR_EVENT, data: payload })
}

/** Writes `<projectRoot>/.part/dev-server.json` so `partom mcp` discovers the running dev server. */
export function writeDevServerDiscovery(projectRoot: string, url: string): string {
  const file = join(projectRoot, DEV_SERVER_DISCOVERY_REL)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(
    file,
    `${JSON.stringify({ url, pid: process.pid, startedAt: Date.now() }, null, 2)}\n`,
    'utf8'
  )
  return file
}

/** Removes `<projectRoot>/.part/dev-server.json` on dev server shutdown. */
export function removeDevServerDiscovery(projectRoot: string): void {
  const file = join(projectRoot, DEV_SERVER_DISCOVERY_REL)
  if (existsSync(file)) rmSync(file, { force: true })
}

/** Per-project in-memory controller for agent activity trail and user-selected focus. */
export class AgentMapController {
  /** Bounded recent MCP activity events per project id. */
  readonly #trails = new Map<string, IAgentMapActivityEvent[]>()
  /** Current user-selected focus per project id. */
  readonly #focus = new Map<string, IAgentMapFocus | null>()
  /** Feed position of the newest call per project id. */
  readonly #seq = new Map<string, number>()

  /** Records one MCP tool activity event for `projectId` and broadcasts it over Vite HMR. */
  recordActivity(
    projectId: string,
    raw: Omit<IAgentMapActivityEvent, 'channel'>,
    server: IViteDevServerLike
  ): IAgentMapActivityEvent {
    const event: IAgentMapActivityEvent = {
      channel: 'activity',
      type: raw.type,
      tool: raw.tool,
      addresses: [...raw.addresses],
      ...(raw.trace === undefined ? {} : { trace: [...raw.trace] }),
      ...(raw.impact === undefined ? {} : { impact: [...raw.impact] }),
      ...(raw.edited === undefined ? {} : { edited: [...raw.edited] }),
      ...(raw.detail === undefined ? {} : { detail: raw.detail }),
      ts: typeof raw.ts === 'number' ? raw.ts : Date.now(),
      seq: this.#nextSeq(projectId)
    }
    let list = this.#trails.get(projectId)
    if (list === undefined) {
      list = []
      this.#trails.set(projectId, list)
    }
    list.push(event)
    // Bounded by compile-time constant MAX_TRAIL_EVENTS (50); O(1) eviction.
    if (list.length > MAX_TRAIL_EVENTS) list.shift()
    broadcastAgentMap(server, event)
    return event
  }

  /**
   * Sets or clears the focus target for `projectId`, validating every address against the current
   * project graph (`AGENT_FOCUS_UNKNOWN_ADDRESS` on unknown address) and broadcasting via HMR.
   */
  setFocus(
    projectId: string,
    project: IProject,
    graph: IGraph,
    input: {
      readonly address?: string
      readonly addresses?: readonly string[]
      readonly note?: string
      readonly clear?: boolean
    },
    server: IViteDevServerLike
  ): IAgentMapFocus | null {
    if (input.clear === true) {
      this.#focus.set(projectId, null)
      broadcastAgentMap(server, { channel: 'focus', focus: null })
      return null
    }
    const rawList =
      Array.isArray(input.addresses) && input.addresses.length > 0
        ? input.addresses
        : typeof input.address === 'string' && input.address.length > 0
          ? [input.address]
          : []
    if (rawList.length === 0) {
      throw createHostError(
        HostErrorCode.AGENT_FOCUS_UNKNOWN_ADDRESS,
        hostErrorText.agentFocusUnknownAddress('')
      )
    }
    /** Validated canonical addresses. */
    const canonical: string[] = []
    for (const raw of rawList) {
      try {
        const resolved = resolveAddressOrThrow(project, graph, raw)
        canonical.push(resolved.canonical)
      } catch (error) {
        throw createHostError(
          HostErrorCode.AGENT_FOCUS_UNKNOWN_ADDRESS,
          hostErrorText.agentFocusUnknownAddress(raw),
          error
        )
      }
    }
    const focus: IAgentMapFocus = {
      address: canonical[0],
      addresses: canonical,
      ...(typeof input.note === 'string' && input.note.length > 0 ? { note: input.note } : {}),
      ts: Date.now()
    }
    this.#focus.set(projectId, focus)
    broadcastAgentMap(server, { channel: 'focus', focus })
    return focus
  }

  /** Next feed position of `projectId`. */
  #nextSeq(projectId: string): number {
    /** Position of the new call. */
    const seq = (this.#seq.get(projectId) ?? 0) + 1
    this.#seq.set(projectId, seq)
    return seq
  }

  /** Calls of `projectId` after feed position `after` (at most the retained trail), oldest first. */
  activity(projectId: string, after: number): IAgentMapActivityPage {
    /** Retained calls after the cursor. */
    const items: IAgentMapActivityEvent[] = []
    // Bounded by MAX_TRAIL_EVENTS (50).
    for (const event of this.#trails.get(projectId) ?? [])
      if ((event.seq ?? 0) > after) items.push(event)
    return { cursor: this.#seq.get(projectId) ?? 0, items }
  }

  /** Returns the current focus and recent activity trail for `projectId`. */
  getState(projectId: string): {
    readonly focus: IAgentMapFocus | null
    readonly trail: readonly IAgentMapActivityEvent[]
  } {
    return {
      focus: this.#focus.get(projectId) ?? null,
      trail: [...(this.#trails.get(projectId) ?? [])]
    }
  }

  /**
   * Handles `POST /__part/agent/event`, `GET /__part/agent/activity` and `GET|POST
   * /__part/agent/focus`.
   */
  async handleHttpRequest(
    req: IncomingMessage,
    res: ServerResponse,
    server: IViteDevServerLike,
    projectId: string,
    getSnapshot: () => { readonly project: IProject; readonly graph: IGraph } | undefined
  ): Promise<void> {
    const pathname = new URL(req.url ?? '/', 'http://localhost').pathname
    if (pathname === '/__part/agent/event') {
      if (req.method !== 'POST') {
        sendJson(res, 405, { ok: false, error: 'method not allowed' })
        return
      }
      try {
        const body = JSON.parse(await readRequestBody(req)) as Omit<
          IAgentMapActivityEvent,
          'channel'
        >
        const validType: IAgentMapActivityKind =
          body.type === 'read' ||
          body.type === 'edit' ||
          body.type === 'check' ||
          body.type === 'impact'
            ? body.type
            : 'read'
        const event = this.recordActivity(
          projectId,
          {
            type: validType,
            tool: typeof body.tool === 'string' ? body.tool : 'unknown',
            addresses: Array.isArray(body.addresses) ? body.addresses.map(String) : [],
            trace: Array.isArray(body.trace) ? body.trace.map(String) : undefined,
            impact: Array.isArray(body.impact) ? body.impact.map(String) : undefined,
            edited: Array.isArray(body.edited) ? body.edited.map(String) : undefined,
            detail: typeof body.detail === 'string' ? body.detail : undefined,
            ts: typeof body.ts === 'number' ? body.ts : Date.now()
          },
          server
        )
        sendJson(res, 200, { ok: true, event })
      } catch (error) {
        sendJson(res, 400, {
          ok: false,
          code: HostErrorCode.EDIT_INVALID_COMMAND,
          error: error instanceof Error ? error.message : String(error)
        })
      }
      return
    }

    if (pathname === '/__part/agent/activity') {
      /** Cursor the editor read up to. */
      const after = Number(
        new URL(req.url ?? '/', 'http://localhost').searchParams.get('after') ?? 0
      )
      sendJson(res, 200, this.activity(projectId, Number.isFinite(after) ? after : 0))
      return
    }

    if (pathname === '/__part/agent/focus') {
      if (req.method === 'GET') {
        sendJson(res, 200, { ok: true, ...this.getState(projectId) })
        return
      }
      if (req.method !== 'POST') {
        sendJson(res, 405, { ok: false, error: 'method not allowed' })
        return
      }
      try {
        const snap = getSnapshot()
        if (snap === undefined) {
          sendJson(res, 404, {
            ok: false,
            code: HostErrorCode.AGENT_FOCUS_UNKNOWN_ADDRESS,
            error: hostErrorText.agentFocusUnknownAddress(projectId)
          })
          return
        }
        const body = JSON.parse(await readRequestBody(req)) as {
          readonly address?: string
          readonly addresses?: readonly string[]
          readonly note?: string
          readonly clear?: boolean
        }
        const focus = this.setFocus(projectId, snap.project, snap.graph, body, server)
        sendJson(res, 200, { ok: true, focus })
      } catch (error) {
        const code =
          error && typeof error === 'object' && 'code' in error
            ? String((error as { code: unknown }).code)
            : HostErrorCode.AGENT_FOCUS_UNKNOWN_ADDRESS
        sendJson(res, code === HostErrorCode.AGENT_FOCUS_UNKNOWN_ADDRESS ? 404 : 400, {
          ok: false,
          code,
          error: error instanceof Error ? error.message : String(error)
        })
      }
      return
    }

    sendJson(res, 404, { ok: false, error: 'not found' })
  }
}
