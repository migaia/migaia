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
import { feedCursor, SequencedFeed, type IFeedPage } from './sequenced-feed.ts'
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
export type IAgentMapActivityPage = IFeedPage<IAgentMapActivityEvent>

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

/** Preview problems kept per project: the latest of a preview session is what the agent needs. */
const MAX_PROBLEMS = 50

/** Longest problem message kept; a stack-sized message would crowd the agent's answer. */
const MAX_PROBLEM_MESSAGE = 2000

/** One problem a dev preview reported (`POST /__part/preview/problem`). */
export type IPreviewProblemReport = {
  readonly kind: string
  readonly message: string
  readonly name?: string
  readonly source?: string
  readonly code?: string
  readonly page?: string
  readonly ts: number
}

/** Page and selection the person views in the editor (`POST /__part/agent/viewing`). */
export type IAgentMapViewing = {
  readonly page: string
  readonly selected: readonly string[]
  readonly ts: number
}

/** JSON object parsed from `text`, or undefined when it is not one. */
function parseJsonRecord(text: string): Readonly<Record<string, unknown>> | undefined {
  try {
    /** Parsed value. */
    const value: unknown = JSON.parse(text)
    return value !== null && typeof value === 'object' && !Array.isArray(value)
      ? (value as Readonly<Record<string, unknown>>)
      : undefined
  } catch {
    // Not JSON: the caller answers 400 with the edit-invalid code, which reports it.
    return undefined
  }
}

/** String field `key` of `body`, if it is one. */
function textField(body: Readonly<Record<string, unknown>>, key: string): string | undefined {
  return typeof body[key] === 'string' ? (body[key] as string) : undefined
}

/** Optional text fields a problem keeps when the preview sent them. */
const PROBLEM_TEXT_FIELDS = ['name', 'source', 'code', 'page'] as const

/** Problem kept for a posted body at time `now` (its own `ts` when it sent a number). */
export function problemOf(
  body: Readonly<Record<string, unknown>>,
  now: number
): IPreviewProblemReport {
  /** Optional text fields present in the body. */
  const optional: Record<string, string> = {}
  // Bounded by PROBLEM_TEXT_FIELDS (4 keys, a module constant).
  for (const key of PROBLEM_TEXT_FIELDS) {
    /** Field value. */
    const value = textField(body, key)
    if (value !== undefined) optional[key] = value
  }
  return {
    kind: textField(body, 'kind') ?? 'error',
    message: (textField(body, 'message') ?? '').slice(0, MAX_PROBLEM_MESSAGE),
    ...optional,
    ts: typeof body.ts === 'number' ? body.ts : now
  }
}

/** View kept for a posted body at time `now`: the page id and the selected addresses. */
export function viewingOf(body: Readonly<Record<string, unknown>>, now: number): IAgentMapViewing {
  /** Selected addresses given. */
  const selected: string[] = []
  if (Array.isArray(body.selected))
    for (const entry of body.selected) if (typeof entry === 'string') selected.push(entry)
  return { page: textField(body, 'page') ?? '', selected, ts: now }
}

/** Per-project in-memory controller for agent activity trail and user-selected focus. */
export class AgentMapController {
  /** Bounded recent MCP activity events per project id, numbered for cursor reads. */
  readonly #trails = new SequencedFeed<IAgentMapActivityEvent>(MAX_TRAIL_EVENTS)
  /** Bounded recent preview problems per project id, numbered for cursor reads. */
  readonly #problems = new SequencedFeed<IPreviewProblemReport>(MAX_PROBLEMS)
  /** Current user-selected focus per project id. */
  readonly #focus = new Map<string, IAgentMapFocus | null>()
  /** Page and selection the person views, per project id. */
  readonly #viewing = new Map<string, IAgentMapViewing>()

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
      ts: typeof raw.ts === 'number' ? raw.ts : Date.now()
    }
    /** Event as kept, with its feed number. */
    const kept = this.#trails.push(projectId, event)
    broadcastAgentMap(server, kept)
    return kept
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

  /** Calls of `projectId` after feed position `after` (at most the retained trail), oldest first. */
  activity(projectId: string, after: number): IAgentMapActivityPage {
    return this.#trails.after(projectId, after)
  }

  /** Records one problem the preview of `projectId` reported. */
  recordProblem(projectId: string, body: Readonly<Record<string, unknown>>, now: number): void {
    this.#problems.push(projectId, problemOf(body, now))
  }

  /** Preview problems of `projectId` after feed position `after`, oldest first. */
  problems(projectId: string, after: number): IFeedPage<IPreviewProblemReport> {
    return this.#problems.after(projectId, after)
  }

  /** Sets the page and selection the person views in `projectId`. */
  setViewing(projectId: string, body: Readonly<Record<string, unknown>>, now: number): void {
    this.#viewing.set(projectId, viewingOf(body, now))
  }

  /** Returns the current focus and recent activity trail for `projectId`. */
  getState(projectId: string): {
    readonly focus: IAgentMapFocus | null
    readonly trail: readonly IAgentMapActivityEvent[]
    readonly viewing: IAgentMapViewing | null
  } {
    return {
      focus: this.#focus.get(projectId) ?? null,
      trail: this.#trails.all(projectId),
      viewing: this.#viewing.get(projectId) ?? null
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

    /** Query of the request. */
    const query = new URL(req.url ?? '/', 'http://localhost').searchParams
    if (pathname === '/__part/agent/activity') {
      sendJson(res, 200, this.activity(projectId, feedCursor(query.get('after'))))
      return
    }

    if (pathname === '/__part/preview/problems') {
      sendJson(res, 200, this.problems(projectId, feedCursor(query.get('after'))))
      return
    }

    if (
      req.method === 'POST' &&
      (pathname === '/__part/preview/problem' || pathname === '/__part/agent/viewing')
    ) {
      /** Posted body. */
      const body = parseJsonRecord(await readRequestBody(req))
      if (body === undefined) {
        sendJson(res, 400, { ok: false, code: HostErrorCode.EDIT_INVALID_COMMAND })
        return
      }
      if (pathname === '/__part/preview/problem') this.recordProblem(projectId, body, Date.now())
      else this.setViewing(projectId, body, Date.now())
      sendJson(res, 200, { ok: true })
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
