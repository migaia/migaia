/**
 * Requests to the service through the console's `/api` relay. Every answer, also a failed one,
 * comes back as `{ ok, status, … }`; nothing is hidden.
 */
import { readTsFailure } from '@migaia/part-contract'
import { defineHelper } from '@migaia/part-host'
import { IDEMPOTENT_COMMANDS } from './request-keys.ts'
import { redirectOnExpiredSession } from './request-session.ts'

/** Body of a POST to `path`: `{ input }` with a key when needed for a command, else the payload. */
function requestBody(path: string, payload: Readonly<Record<string, unknown>>): unknown {
  /** Command name of a `/cmd/<name>` path. */
  const command = /\/cmd\/([^/]+)$/.exec(path)?.[1]
  if (command === undefined) return payload
  return {
    input:
      IDEMPOTENT_COMMANDS.has(command) && payload.idempotencyKey === undefined
        ? { idempotencyKey: crypto.randomUUID(), ...payload }
        : payload
  }
}

/** Failure envelope of a request that never reached the relay. */
function networkFailure(err: unknown): unknown {
  return {
    ok: false,
    status: 0,
    error: {
      code: 'NETWORK_ERROR',
      message: err instanceof Error ? err.message : String(err)
    }
  }
}

/**
 * Reads a relay answer into the envelope effects expect: `{ ok, status, ...body }`, with the `TS-`
 * header failure code over the body's on errors; an expired session redirects to sign-in.
 */
async function readRelayAnswer(path: string, res: Response): Promise<unknown> {
  /** Parsed JSON response body when valid JSON is returned. */
  const parsed = (await res.json().catch(() => undefined)) as Record<string, unknown> | undefined
  if (!res.ok) {
    /** Failure named by the `TS-` headers; the code and fallback message a frontend reads first. */
    const named = readTsFailure(res.headers)
    /** Structured error object from the body, or a synthesized HTTP status error. */
    const bodyErr =
      parsed !== undefined && typeof parsed.error === 'object' && parsed.error !== null
        ? (parsed.error as Record<string, unknown>)
        : {
            code: typeof parsed?.code === 'string' ? parsed.code : `HTTP_${res.status}`,
            message:
              typeof parsed?.message === 'string' && parsed.message !== ''
                ? parsed.message
                : res.statusText || `HTTP ${res.status}`
          }
    /** Error object with the header code, and the header message when it has one, over the body. */
    const errObj =
      named === undefined
        ? bodyErr
        : {
            ...bodyErr,
            code: named.code,
            ...(named.message !== '' ? { message: named.message } : {})
          }
    const errCode = typeof errObj.code === 'string' ? errObj.code : `HTTP_${res.status}`
    redirectOnExpiredSession(path, errCode)
    return {
      ok: false,
      status: res.status,
      error: errObj,
      ...(Array.isArray(parsed?.blockers) ? { blockers: parsed.blockers } : {})
    }
  }
  if (parsed !== undefined && parsed.error !== undefined) {
    return { ok: false, status: res.status, ...parsed }
  }
  return parsed !== undefined
    ? { ok: true, status: res.status, ...parsed }
    : { ok: true, status: res.status }
}

/** Sends one request and reads the answer envelope. */
export async function sendRequest(path: string, init?: RequestInit): Promise<unknown> {
  /** Relay response. */
  let res: Response
  try {
    res = await fetch(path, init)
  } catch (err) {
    return networkFailure(err)
  }
  return readRelayAnswer(path, res)
}

/** Posts JSON: a command at `…/cmd/<name>`, or the payload as it is at any other path. */
export function postCommand(
  path: string,
  payload: Readonly<Record<string, unknown>>
): Promise<unknown> {
  return sendRequest(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(requestBody(path, payload))
  })
}

/** JSON body of a GET; undefined when the service refuses it or the body is not JSON. */
export async function readJson(path: string): Promise<unknown> {
  const res = await fetch(path, { method: 'GET', headers: { accept: 'application/json' } })
  if (!res.ok) return undefined
  return res.json().catch(() => undefined)
}

export default defineHelper({})
