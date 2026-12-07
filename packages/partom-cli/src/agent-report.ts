/**
 * Fire-and-forget MCP agent-map reporter and `graph_focus` client (`@migaia/partom-cli`):
 *
 * - Discovers a running project dev server via `PART_DEV_SERVER_URL` env or `.part/dev-server.json`.
 * - Reports MCP tool calls via fire-and-forget HTTP POST (`/__part/agent/event`): failures are
 *   reported via `reportError(AGENT_DEV_SERVER_UNREACHABLE)` and NEVER thrown into the tool call.
 * - Fetches user-set focus (`GET /__part/agent/focus`) for the `graph_focus` MCP tool.
 */
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createHostError, HostErrorCode, hostErrorText } from '@migaia/part-host'

/** Optional error sink for fire-and-forget agent-map reporting failures (defaults to stderr). */
let agentReportErrorSink: ((error: Error) => void) | undefined

/**
 * Registers a listener receiving `AGENT_DEV_SERVER_UNREACHABLE` errors from fire-and-forget
 * reports.
 */
export function setAgentReportErrorSink(sink: ((error: Error) => void) | undefined): void {
  agentReportErrorSink = sink
}

/** Activity event payload posted to `/__part/agent/event`. */
export type IMcpActivityReport = {
  readonly type: 'read' | 'edit' | 'check' | 'impact'
  readonly tool: string
  readonly addresses: readonly string[]
  readonly trace?: readonly string[]
  readonly impact?: readonly string[]
  readonly edited?: readonly string[]
  readonly detail?: string
  readonly ts: number
}

/** Focus response returned by `GET /__part/agent/focus`. */
export type IDevServerFocusResponse = {
  readonly ok: boolean
  readonly focus: {
    readonly address: string
    readonly addresses: readonly string[]
    readonly note?: string
    readonly ts: number
  } | null
  readonly trail: readonly Record<string, unknown>[]
  /** Page and selected addresses the person views in the editor; absent before any report. */
  readonly viewing?: {
    readonly page: string
    readonly selected: readonly string[]
    readonly ts: number
  } | null
}

/** Problems a dev preview reported after a cursor, and the cursor to read from next. */
export type IPreviewProblemsPage = {
  readonly cursor: number
  readonly items: readonly Record<string, unknown>[]
}

/** Short HTTP timeout in milliseconds so reporting never stalls an MCP tool call. */
const REPORT_TIMEOUT_MS = 400

/** Resolves the active dev server base URL from `PART_DEV_SERVER_URL` or `.part/dev-server.json`. */
export function discoverDevServerUrl(projectRoot: string): string | undefined {
  const fromEnv = process.env.PART_DEV_SERVER_URL?.trim()
  if (fromEnv !== undefined && fromEnv.length > 0) return fromEnv.replace(/\/$/, '')
  const discoveryFile = join(projectRoot, '.part', 'dev-server.json')
  if (!existsSync(discoveryFile)) return undefined
  try {
    const parsed = JSON.parse(readFileSync(discoveryFile, 'utf8')) as { readonly url?: string }
    if (typeof parsed.url === 'string' && parsed.url.length > 0) {
      return parsed.url.replace(/\/$/, '')
    }
  } catch {
    return undefined
  }
  return undefined
}

/**
 * Reports one MCP tool call to the discovered dev server without blocking or throwing. Unreachable
 * dev server errors are routed to `reportError` with `AGENT_DEV_SERVER_UNREACHABLE`.
 */
export function reportMcpActivity(projectRoot: string, report: IMcpActivityReport): void {
  const baseUrl = discoverDevServerUrl(projectRoot)
  if (baseUrl === undefined) return
  const target = `${baseUrl}/__part/agent/event`
  void fetch(target, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(report),
    signal: AbortSignal.timeout(REPORT_TIMEOUT_MS)
  }).catch((error) => {
    const coded = createHostError(
      HostErrorCode.AGENT_DEV_SERVER_UNREACHABLE,
      hostErrorText.agentDevServerUnreachable(target),
      error
    )
    if (agentReportErrorSink !== undefined) agentReportErrorSink(coded)
    else process.stderr.write(`[${coded.source}/${coded.code}] ${coded.message}\n`)
  })
}

/**
 * Fetches the current "point agent here" focus from the project's running dev server. Throws coded
 * `AGENT_DEV_SERVER_UNREACHABLE` when no dev server is registered or reachable.
 */
export function fetchDevServerFocus(projectRoot: string): Promise<IDevServerFocusResponse> {
  return fetchDevServerJson<IDevServerFocusResponse>(projectRoot, '/__part/agent/focus')
}

/**
 * GETs `path` from the dev server of `projectRoot` as JSON; throws `AGENT_DEV_SERVER_UNREACHABLE`
 * when none is registered, it does not answer, or it answers with an error status.
 */
export async function fetchDevServerJson<T>(projectRoot: string, path: string): Promise<T> {
  const baseUrl = discoverDevServerUrl(projectRoot)
  if (baseUrl === undefined) {
    throw createHostError(
      HostErrorCode.AGENT_DEV_SERVER_UNREACHABLE,
      hostErrorText.agentDevServerUnreachable('(none registered)')
    )
  }
  const target = `${baseUrl}${path}`
  try {
    const res = await fetch(target, {
      method: 'GET',
      signal: AbortSignal.timeout(1500)
    })
    if (!res.ok) {
      throw createHostError(
        HostErrorCode.AGENT_DEV_SERVER_UNREACHABLE,
        hostErrorText.agentDevServerUnreachable(target)
      )
    }
    return (await res.json()) as T
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error) throw error
    throw createHostError(
      HostErrorCode.AGENT_DEV_SERVER_UNREACHABLE,
      hostErrorText.agentDevServerUnreachable(target),
      error
    )
  }
}

/**
 * Two-way agent channel between an MCP server and the people editing the project: `report` sends
 * one tool call's activity to them (never throws, never blocks the tool), and `focus` reads the
 * target a person pointed the agent at. A local server uses the project's dev server; a hosted
 * server passes its own channel.
 */
export type IAgentChannel = {
  readonly report: (activity: IMcpActivityReport) => void
  readonly focus: () => Promise<IDevServerFocusResponse>
  /** Problems the preview reported after cursor `after`. */
  readonly problems: (after: number) => Promise<IPreviewProblemsPage>
}

/** Agent channel through the dev server the project names (local MCP next to `partom dev`). */
export class DevServerAgentChannel implements IAgentChannel {
  /** Project root whose dev server discovery file or env names the target. */
  readonly #projectRoot: string

  /** Creates a channel for the dev server of `projectRoot`. */
  constructor(projectRoot: string) {
    this.#projectRoot = projectRoot
  }

  /** Reports one tool call to the dev server, fire-and-forget. */
  report = (activity: IMcpActivityReport): void => {
    reportMcpActivity(this.#projectRoot, activity)
  }

  /** Reads the focus from the dev server; throws `AGENT_DEV_SERVER_UNREACHABLE` without one. */
  focus = (): Promise<IDevServerFocusResponse> => fetchDevServerFocus(this.#projectRoot)

  /** Reads preview problems from the dev server; throws `AGENT_DEV_SERVER_UNREACHABLE` without one. */
  problems = (after: number): Promise<IPreviewProblemsPage> =>
    fetchDevServerJson<IPreviewProblemsPage>(
      this.#projectRoot,
      `/__part/preview/problems?after=${after}`
    )
}
