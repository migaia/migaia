/**
 * Canonical address grammar and O(n) bounded suggestion ranking (`@migaia/part-host`): Every graph
 * node, edge end, finding, edit, and MCP argument uses one address form:
 * `<kind>:<id>[#<fragment>]`, e.g.:
 *
 * - `store:orders-view`, `effect:order-actions`, `page:orders`, `theme:tianshu`
 * - `node:orders/orders-table`, `node:orders/orders-table#on.click`,
 *   `node:orders/orders-table#bind.rows`
 * - `slot:shadcn:multi-select#selectedTags`, `slot:layout:admin#main`
 * - `part:shadcn:button#prop.variant`, `errors:admin#ORDER_LOCKED`, `messages:admin#orders.title`
 */
import type { ICodedError } from '@migaia/part-runtime'
import { createHostError, HostErrorCode } from './error-code.ts'
import { hostErrorText } from './text.ts'

/** All valid canonical address kinds. */
export const ADDRESS_KINDS = {
  store: 'store',
  derive: 'derive',
  resource: 'resource',
  effect: 'effect',
  errors: 'errors',
  context: 'context',
  model: 'model',
  hook: 'hook',
  helper: 'helper',
  messages: 'messages',
  layout: 'layout',
  theme: 'theme',
  style: 'style',
  rules: 'rules',
  flow: 'flow',
  part: 'part',
  fragment: 'fragment',
  page: 'page',
  node: 'node',
  slot: 'slot'
} as const

/** Union of all valid canonical address kind strings. */
export type IAddressKind = keyof typeof ADDRESS_KINDS

/** Parsed canonical address with optional `#<fragment>` sub-locator. */
export type IParsedAddress = {
  readonly kind: IAddressKind
  readonly id: string
  readonly fragment?: string
  /** For `node:<page>/<nodeId>` addresses: owning page id. */
  readonly pageId?: string
  /** For `node:<page>/<nodeId>` addresses: node id inside the page. */
  readonly nodeId?: string
}

/** Coded error thrown on unknown addresses, carrying bounded same-kind suggestions. */
export type IUnknownAddressError = ICodedError & {
  readonly address: string
  readonly suggestions: readonly string[]
}

/** Maximum candidate string length compared in bounded Levenshtein distance (keeps rank O(n)). */
const MAX_RANK_LEN = 32

/**
 * Parses a canonical `<kind>:<id>[#<fragment>]` address string, throwing `INVALID_ADDRESS` on
 * error.
 */
export function parseAddress(raw: string): IParsedAddress {
  const trimmed = raw.trim()
  const colon = trimmed.indexOf(':')
  if (colon <= 0) {
    throw createHostError(
      HostErrorCode.INVALID_ADDRESS,
      hostErrorText.invalidAddress(raw, 'expected "<kind>:<id>[#<subpath>]"')
    )
  }
  /** Leading kind segment before first `:`. */
  const rawKind = trimmed.slice(0, colon)
  if (!(rawKind in ADDRESS_KINDS)) {
    throw createHostError(
      HostErrorCode.INVALID_ADDRESS,
      hostErrorText.invalidAddress(raw, `unsupported kind "${rawKind}"`)
    )
  }
  const kind = rawKind as IAddressKind
  /** Remainder after `<kind>:`. */
  const rest = trimmed.slice(colon + 1)
  /** Position of optional `#` sub-locator. */
  const hash = rest.indexOf('#')
  /** Entity identifier before `#`. */
  const id = hash >= 0 ? rest.slice(0, hash) : rest
  /** Optional sub-locator after `#`. */
  const fragment = hash >= 0 ? rest.slice(hash + 1) : undefined
  if (id.length === 0) {
    throw createHostError(
      HostErrorCode.INVALID_ADDRESS,
      hostErrorText.invalidAddress(raw, 'missing entity id')
    )
  }
  if (hash >= 0 && (fragment === undefined || fragment.length === 0)) {
    throw createHostError(
      HostErrorCode.INVALID_ADDRESS,
      hostErrorText.invalidAddress(raw, 'empty "#" fragment')
    )
  }
  if (kind === 'slot' && fragment === undefined) {
    throw createHostError(
      HostErrorCode.INVALID_ADDRESS,
      hostErrorText.invalidAddress(raw, 'slot address must be "slot:<owner>#<slot>"')
    )
  }
  if (kind === 'node') {
    const slash = id.indexOf('/')
    if (slash <= 0 || slash === id.length - 1) {
      throw createHostError(
        HostErrorCode.INVALID_ADDRESS,
        hostErrorText.invalidAddress(raw, 'node address must be "node:<page>/<nodeId>"')
      )
    }
    return {
      kind,
      id,
      pageId: id.slice(0, slash),
      nodeId: id.slice(slash + 1),
      ...(fragment === undefined ? {} : { fragment })
    }
  }
  return {
    kind,
    id,
    ...(fragment === undefined ? {} : { fragment })
  }
}

/** Formats a parsed address back to its canonical `<kind>:<id>[#<fragment>]` string. */
export function formatAddress(addr: IParsedAddress): string {
  const base =
    addr.kind === 'node' && addr.pageId !== undefined && addr.nodeId !== undefined
      ? `node:${addr.pageId}/${addr.nodeId}`
      : `${addr.kind}:${addr.id}`
  return addr.fragment === undefined ? base : `${base}#${addr.fragment}`
}

/** True when `raw` parses as a syntactically valid canonical address. */
export function isValidAddress(raw: string): boolean {
  try {
    parseAddress(raw)
    return true
  } catch {
    return false
  }
}

/** Computes bounded edit distance between two strings truncated to `MAX_RANK_LEN` (O(1) per pair). */
function boundedEditDistance(a: string, b: string): number {
  const s1 = a.length > MAX_RANK_LEN ? a.slice(0, MAX_RANK_LEN) : a
  const s2 = b.length > MAX_RANK_LEN ? b.slice(0, MAX_RANK_LEN) : b
  const m = s1.length
  const n = s2.length
  if (m === 0) return n
  if (n === 0) return m
  /** Previous DP row buffer for O(min(m,n)) space. */
  const prev = Array.from<number>({ length: n + 1 })
  /** Current DP row buffer. */
  const curr = Array.from<number>({ length: n + 1 })
  for (let j = 0; j <= n; j += 1) prev[j] = j
  for (let i = 1; i <= m; i += 1) {
    curr[0] = i
    const c1 = s1.charCodeAt(i - 1)
    for (let j = 1; j <= n; j += 1) {
      const cost = c1 === s2.charCodeAt(j - 1) ? 0 : 1
      const del = prev[j] + 1
      const ins = curr[j - 1] + 1
      const sub = prev[j - 1] + cost
      curr[j] = del < ins ? (del < sub ? del : sub) : ins < sub ? ins : sub
    }
    for (let j = 0; j <= n; j += 1) prev[j] = curr[j]
  }
  return prev[n]
}

/**
 * Ranks up to `limit` (default 5) closest candidates for `target` in strictly O(n * limit) time
 * with zero `.sort()` calls over the full candidate list.
 */
export function rankSuggestions(
  target: string,
  candidates: Iterable<string>,
  limit = 5
): readonly string[] {
  const needle = target.toLowerCase()
  /** Fixed-size top-K buffer kept in ascending score order (K <= 5). */
  const top: { readonly value: string; readonly score: number }[] = []
  for (const cand of candidates) {
    const lower = cand.toLowerCase()
    const dist = boundedEditDistance(needle, lower)
    const prefixBonus = lower.startsWith(needle) || needle.startsWith(lower) ? -4 : 0
    const containsBonus = lower.includes(needle) || needle.includes(lower) ? -2 : 0
    const score = dist + prefixBonus + containsBonus
    if (top.length < limit || score < top[top.length - 1].score) {
      let pos = top.length
      for (let i = 0; i < top.length; i += 1) {
        if (score < top[i].score) {
          pos = i
          break
        }
      }
      top.splice(pos, 0, { value: cand, score })
      if (top.length > limit) top.pop()
    }
  }
  return top.map((entry) => entry.value)
}

/** Creates a coded `UNKNOWN_ADDRESS` error carrying up to 5 same-kind suggestions. */
export function createUnknownAddressError(
  raw: string,
  suggestions: readonly string[]
): IUnknownAddressError {
  const base = createHostError(
    HostErrorCode.UNKNOWN_ADDRESS,
    hostErrorText.unknownAddress(raw, suggestions)
  )
  return Object.assign(base, { address: raw, suggestions })
}
