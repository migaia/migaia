/**
 * Request form of the Data tab: the flat ui fields that hold one HTTP operation of a resource while
 * it is typed, the requests the editor wrote that the form can reopen, and the
 * `set-resource-request` payload of the typed fields.
 */
import { defineHelper } from '@migaia/part-host'
import type { IState } from '../types.ts'

/** Pick value of a request not saved yet; the form starts empty for it. */
export const REQUEST_NEW = '__new__'

/** Flat ui fields of the request form. */
export type IRequestFields = {
  readonly requestPick: string
  readonly requestResource: string
  readonly requestOp: string
  readonly requestMethod: string
  readonly requestPath: string
  readonly requestParams: string
  readonly requestRead: boolean
  readonly requestError: string
}

/** Typed request, as the form resolves it before saving. */
export type IRequestDraft = {
  readonly resource: string
  readonly op: string
  readonly method: string
  readonly path: string
  readonly params: string
  readonly read: boolean
}

/** Request recorded under a resource's `requests`. */
type IStoredRequest = {
  readonly method?: string
  readonly path?: string
  readonly params?: readonly string[]
}

/** `resource.op` keys of every request the editor wrote, in unit order. */
export function requestPicks(state: IState | undefined): string[] {
  /** Keys found. */
  const out: string[] = []
  for (const unit of state?.units ?? []) {
    if (unit.kind !== 'resource') continue
    for (const op of Object.keys((unit.config?.requests ?? {}) as object))
      out.push(`${unit.id}.${op}`)
  }
  return out
}

/**
 * Form fields for `pick` (`resource.op`): the stored request of an editor-written operation, or
 * blank fields on `resource` for a new request and for a pick that no longer exists.
 */
export function requestFields(
  state: IState | undefined,
  pick: string,
  resource: string
): IRequestFields {
  /** Split point between the resource and the operation. */
  const dot = pick === REQUEST_NEW ? -1 : pick.indexOf('.')
  /** Operation name of the pick. */
  const op = pick.slice(dot + 1)
  /** Resource config of the pick. */
  const config = state?.units.find(
    (u) => u.kind === 'resource' && u.id === pick.slice(0, dot)
  )?.config
  /** Requests of the resource. */
  const requests = (config?.requests ?? {}) as Readonly<Record<string, IStoredRequest>>
  /** Stored request of the pick. */
  const stored = dot > 0 && Object.hasOwn(requests, op) ? requests[op] : undefined
  return {
    requestPick: stored === undefined ? REQUEST_NEW : pick,
    requestResource: stored === undefined ? resource : pick.slice(0, dot),
    requestOp: stored === undefined ? '' : op,
    requestMethod: stored === undefined ? '' : (stored.method ?? 'GET'),
    requestPath: stored?.path ?? '',
    requestParams: (stored?.params ?? []).join(', '),
    requestRead: stored !== undefined && ((config?.reads ?? []) as readonly string[]).includes(op),
    requestError: ''
  }
}

/** `set-resource-request` payload of `draft`, with the parameters split on commas. */
export function requestPayload(draft: IRequestDraft): Record<string, unknown> {
  return {
    resource: draft.resource,
    op: draft.op.trim(),
    method: draft.method,
    path: draft.path.trim(),
    params: draft.params
      .split(',')
      .map((name) => name.trim())
      .filter((name) => name !== ''),
    read: draft.read
  }
}

export default defineHelper({})
