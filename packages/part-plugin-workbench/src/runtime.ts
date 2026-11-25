/**
 * Pure runtime store state and command transport for `@migaia/part-plugin-workbench`
 * (`initialWorkbenchSession`, `runWorkbenchCommand`). Zero `@migaia/part-host` imports.
 */
import { ERROR_SOURCE, PartWorkbenchErrorCode, type IPartWorkbenchErrorCode } from './error-code.ts'

/** Initial reactive state for the `workbench:session` store. */
export type IWorkbenchSessionState = {
  /** Active tenant slug. */
  readonly tenant: string
  /** Active workspace slug within the tenant. */
  readonly workspace: string
  /** Active project slug within the workspace. */
  readonly project: string
  /** Authenticated principal identifier. */
  readonly principal: string
}

/** Default initial state backing `workbench:session` and `workbench:session-context`. */
export const initialWorkbenchSession: IWorkbenchSessionState = {
  tenant: '',
  workspace: '',
  project: '',
  principal: ''
}

/** Coded error shape produced by `runWorkbenchCommand`. */
export type IWorkbenchCodedError = Error & {
  /** Stable error domain (`'part.workbench'`). */
  readonly source: typeof ERROR_SOURCE
  /** Semantic error code from `PartWorkbenchErrorCode`. */
  readonly code: IPartWorkbenchErrorCode
}

/** Structured request accepted by `runWorkbenchCommand`. */
export type IWorkbenchCommandInput = {
  /** Command identifier dispatched to the catalog/workbench endpoint. */
  readonly command: string
  /** Optional JSON-serializable command payload. */
  readonly payload?: unknown
  /** Optional command endpoint URL (default `'/api/workbench/command'`). */
  readonly endpoint?: string
  /** Optional extra HTTP headers merged with `content-type: application/json`. */
  readonly headers?: Readonly<Record<string, string>>
  /** Optional `AbortSignal` cancelling the in-flight request. */
  readonly signal?: AbortSignal
  /** Optional `fetch` override for testing or custom transports. */
  readonly fetchImpl?: typeof globalThis.fetch
}

/** Normalized response returned by `runWorkbenchCommand`. */
export type IWorkbenchCommandResponse<T = unknown> = {
  /** Whether the command succeeded. */
  readonly ok: boolean
  /** HTTP status code returned by the endpoint. */
  readonly status: number
  /** Decoded payload from the endpoint (`body.data` when enveloped, otherwise full body). */
  readonly data: T
}

/** Attaches stable `source` and `code` properties onto an error without replacing its native type. */
function tagWorkbenchError(error: Error, code: IPartWorkbenchErrorCode): IWorkbenchCodedError {
  Object.defineProperties(error, {
    source: { value: ERROR_SOURCE, enumerable: true, configurable: true },
    code: { value: code, enumerable: true, configurable: true }
  })
  return error as IWorkbenchCodedError
}

/** Builds a coded `part.workbench` error preserving an optional `cause`. */
function createWorkbenchError(
  code: IPartWorkbenchErrorCode,
  message: string,
  cause?: unknown
): IWorkbenchCodedError {
  /** Base Error carrying original failure cause. */
  const error = new Error(message, cause === undefined ? undefined : { cause })
  return tagWorkbenchError(error, code)
}

/** Normalizes string or object input passed to `runWorkbenchCommand`. */
function normalizeCommandInput(
  raw: IWorkbenchCommandInput | string | Record<string, unknown> | undefined
): IWorkbenchCommandInput {
  if (typeof raw === 'string') return { command: raw }
  if (raw && typeof raw === 'object') {
    /** Candidate object record. */
    const rec = raw as Record<string, unknown>
    return {
      command: typeof rec.command === 'string' ? rec.command : '',
      payload: rec.payload,
      endpoint: typeof rec.endpoint === 'string' ? rec.endpoint : undefined,
      headers:
        rec.headers && typeof rec.headers === 'object'
          ? (rec.headers as Readonly<Record<string, string>>)
          : undefined,
      signal: rec.signal instanceof AbortSignal ? rec.signal : undefined,
      fetchImpl:
        typeof rec.fetchImpl === 'function' ? (rec.fetchImpl as typeof globalThis.fetch) : undefined
    }
  }
  return { command: '' }
}

/** Checks whether an unknown caught error represents a native AbortError or TimeoutError. */
function classifyDomAbortError(error: unknown): IPartWorkbenchErrorCode | undefined {
  if (!(error instanceof Error)) return undefined
  if (error.name === 'TimeoutError') return PartWorkbenchErrorCode.commandTimeout
  if (error.name === 'AbortError') return PartWorkbenchErrorCode.commandAborted
  return undefined
}

/**
 * Executes one workbench command over HTTP `fetch` (`workbench:command-transport`), classifying
 * abort, timeout, coded server refusal, and transport failure with `PartWorkbenchErrorCode`.
 */
export async function runWorkbenchCommand<T = unknown>(
  rawInput?: IWorkbenchCommandInput | string | Record<string, unknown>
): Promise<IWorkbenchCommandResponse<T>> {
  /** Normalized command options. */
  const input = normalizeCommandInput(rawInput)
  /** Target command URL. */
  const endpoint = input.endpoint ?? '/api/workbench/command'
  /** Active fetch implementation. */
  const fetchFn = input.fetchImpl ?? globalThis.fetch
  if (typeof fetchFn !== 'function') {
    throw createWorkbenchError(
      PartWorkbenchErrorCode.commandFailed,
      `Fetch implementation unavailable for command "${input.command}"`
    )
  }

  /** HTTP response returned by the command endpoint. */
  let response: Response
  try {
    response = await fetchFn(endpoint, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...input.headers
      },
      body: JSON.stringify({ command: input.command, payload: input.payload }),
      signal: input.signal
    })
  } catch (error) {
    /** Classified abort/timeout code when applicable. */
    const domCode = classifyDomAbortError(error)
    if (domCode !== undefined && error instanceof Error) {
      throw tagWorkbenchError(error, domCode)
    }
    throw createWorkbenchError(
      PartWorkbenchErrorCode.commandFailed,
      `Workbench command "${input.command}" failed to reach ${endpoint}`,
      error
    )
  }

  /** Raw response body text. */
  const text = await response.text()
  /** Parsed JSON body when decodable. */
  let parsed: unknown
  try {
    parsed = text === '' ? {} : JSON.parse(text)
  } catch (error) {
    throw createWorkbenchError(
      PartWorkbenchErrorCode.commandFailed,
      `Workbench command "${input.command}" returned non-JSON status ${response.status}`,
      error
    )
  }

  if (!response.ok) {
    /** Whether the server body carries a structured refusal code or message. */
    const hasCodedRefusal =
      parsed !== null &&
      typeof parsed === 'object' &&
      ('code' in parsed || 'error' in parsed || 'issues' in parsed)
    if (response.status >= 400 && response.status < 500 && hasCodedRefusal) {
      /** Human-readable refusal detail. */
      const rec = parsed as Record<string, unknown>
      /** Refusal summary text. */
      const detail = typeof rec.message === 'string' ? rec.message : `HTTP ${response.status}`
      throw createWorkbenchError(
        PartWorkbenchErrorCode.commandRejected,
        `Workbench command "${input.command}" rejected: ${detail}`,
        parsed
      )
    }
    throw createWorkbenchError(
      PartWorkbenchErrorCode.commandFailed,
      `Workbench command "${input.command}" failed with HTTP ${response.status}`,
      parsed
    )
  }

  /** Extracted data payload from standard `{ ok, data }` envelope or raw JSON body. */
  const data =
    parsed !== null && typeof parsed === 'object' && 'data' in parsed
      ? ((parsed as Record<string, unknown>).data as T)
      : (parsed as T)
  return { ok: true, status: response.status, data }
}
