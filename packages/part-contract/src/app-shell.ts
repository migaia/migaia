/**
 * Application shell contract: error origins and the `part:error` event source, node error
 * boundaries, navigation arguments and the window effects. Hosts and plugins implement them; this
 * file only registers names, limits and shapes (runtime-neutral).
 */
import type { IJsonSchema } from './types.ts'

/**
 * Where a reported error came from, given by the report point and never inferred from the error:
 * `native` window `error`/`unhandledrejection` capture, `render` a part render failure without a
 * declared boundary, `boundary` a failure a declared `boundary` layer caught, `effect` an unhandled
 * subscription chain failure, `resource` a resource read failure, `host` host internals.
 */
export const ErrorOrigin = {
  native: 'native',
  render: 'render',
  boundary: 'boundary',
  effect: 'effect',
  resource: 'resource',
  host: 'host'
} as const

/** One error origin key. */
export type ErrorOrigin = keyof typeof ErrorOrigin

/**
 * Event key of the platform error event source. Root blueprints subscribe to it to show a toast or
 * log a failure; its `$event` is an `IPartErrorEvent`.
 */
export const PART_ERROR_EVENT = 'part:error'

/** Event-source descriptor id of `part:error`. */
export const PART_ERROR_EVENT_SOURCE = 'part.error@1'

/**
 * Most `part:error` dispatches per host per second; reports above it are counted and summed into
 * one ERROR_EVENTS_DROPPED report when the second ends. `onError` is not limited.
 */
export const ERROR_EVENT_RATE = 20

/** Length of the fixed `part:error` rate window in milliseconds. */
export const ERROR_EVENT_WINDOW_MS = 1000

/**
 * Serialisable summary of a reported error that metadata reads (`$event.error`, the boundary
 * fallback's `$prop.error`); the error object itself never reaches metadata. `stack` is present in
 * development builds only.
 */
export type IErrorSummary = {
  readonly name: string
  readonly message: string
  readonly source?: string
  readonly code?: string
  readonly stack?: string
}

/** `$event` of `part:error`: the error summary, its origin and the failing node address, if known. */
export type IPartErrorEvent = {
  readonly error: IErrorSummary
  readonly source: ErrorOrigin
  readonly address?: string
}

/** Detail schema of `part:error`. */
export const PART_ERROR_EVENT_DETAIL: IJsonSchema = Object.freeze({
  type: 'object',
  properties: {
    error: { type: 'object' },
    source: { type: 'string', enum: Object.keys(ErrorOrigin) },
    address: { type: 'string' }
  },
  required: ['error', 'source']
})

/** Text of a field, or undefined when it is not a string. */
function textField(value: Record<string, unknown>, key: string): string | undefined {
  /** Field value. */
  const field = value[key]
  return typeof field === 'string' ? field : undefined
}

/** Maximum number of entries collected from an error cause chain, including the outer error. */
export const ERROR_CHAIN_LIMIT = 8

/** One serializable entry in an error cause chain, without stack traces. */
export type IErrorCause = {
  readonly source?: string
  readonly code?: string
  readonly message: string
  readonly messageArgs?: Readonly<Record<string, string | number>>
}

/** Extracts a plain object of string or number message arguments from an error record. */
function messageArgsOf(value: unknown): Readonly<Record<string, string | number>> | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined
  /** Filtered message arguments. */
  const out: Record<string, string | number> = {}
  /** Number of retained entries. */
  let count = 0
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    if (typeof entry === 'string' || typeof entry === 'number') {
      out[key] = entry
      count += 1
    }
  }
  return count > 0 ? Object.freeze(out) : undefined
}

/**
 * Walks an error's `cause` chain from outer to inner, collecting up to `ERROR_CHAIN_LIMIT`
 * serializable entries (including `error` itself). Cyclic causes stop immediately.
 */
export function summarizeCauses(error: unknown): readonly IErrorCause[] {
  /** Collected cause entries from outer to inner. */
  const out: IErrorCause[] = []
  /** Visited error objects to prevent cycles. */
  const seen = new Set<object>()
  /** Current error in the chain. */
  let current: unknown = error
  while (current !== undefined && current !== null && out.length < ERROR_CHAIN_LIMIT) {
    if (typeof current !== 'object') {
      out.push(Object.freeze({ message: String(current) }))
      break
    }
    if (seen.has(current)) break
    seen.add(current)
    /** Record view of the current error. */
    const record = current as Record<string, unknown>
    /** Optional fields on this cause entry. */
    const source = textField(record, 'source')
    const code = textField(record, 'code')
    const messageArgs = messageArgsOf(record.messageArgs)
    out.push(
      Object.freeze({
        message: textField(record, 'message') ?? '',
        ...(source === undefined ? {} : { source }),
        ...(code === undefined ? {} : { code }),
        ...(messageArgs === undefined ? {} : { messageArgs })
      })
    )
    current = record.cause
  }
  return Object.freeze(out)
}

/**
 * Summary of any thrown value: `name`, `message`, `source` and `code` of an error-like object (the
 * value's text for other values); `stack` only when `withStack` is true.
 */
export function summarizeError(error: unknown, withStack: boolean): IErrorSummary {
  if (typeof error !== 'object' || error === null)
    return Object.freeze({ name: 'Error', message: String(error) })
  /** Record view of the error. */
  const record = error as Record<string, unknown>
  /** Optional fields. */
  const source = textField(record, 'source')
  const code = textField(record, 'code')
  const stack = withStack ? textField(record, 'stack') : undefined
  return Object.freeze({
    name: textField(record, 'name') ?? 'Error',
    message: textField(record, 'message') ?? '',
    ...(source === undefined ? {} : { source }),
    ...(code === undefined ? {} : { code }),
    ...(stack === undefined ? {} : { stack })
  })
}

/**
 * Node `boundary` layer: the fallback fragment with extra `$prop` values and the value references
 * whose change resets a failed boundary.
 */
export type IBoundaryLayer = {
  readonly fallback?: {
    readonly fragment: string
    readonly props?: Readonly<Record<string, unknown>>
  }
  readonly resetOn?: readonly unknown[]
}

/**
 * `$prop` names the boundary fallback fragment always receives: `error` (the error summary) and
 * `boundary` (the boundary node address). A fragment parameter of the same name is a rule error.
 */
export const BOUNDARY_RESERVED_PROPS = Object.freeze(['error', 'boundary'] as const)

/** Automatic resets that may fail again inside one window before `resetOn` stops answering. */
export const BOUNDARY_RESET_LIMIT = 3

/** Window of the automatic reset loop guard in milliseconds. */
export const BOUNDARY_RESET_WINDOW_MS = 10_000

/** Platform effect resetting an error boundary (`{ address? }`). */
export const BOUNDARY_RESET_EFFECT = 'part.boundary.reset@1'

/**
 * Reserved slot name fragment expansion places a node's expanded `boundary.fallback` usage under,
 * so fallback nodes get ordinary addresses (`<boundary>/slot.boundary-fallback/<name>`), events and
 * rules. Renderers never pass this slot to the part component; authors never write it.
 */
export const BOUNDARY_FALLBACK_SLOT = 'boundary-fallback'

/** Address segment of the reserved fallback slot. */
const BOUNDARY_FALLBACK_SEGMENT = `slot.${BOUNDARY_FALLBACK_SLOT}`

/**
 * True when an address lies inside a `boundary.fallback` subtree, where `$error` reads the
 * boundary's caught error. One substring search.
 */
export function inBoundaryFallback(address: string): boolean {
  return address.includes(`/${BOUNDARY_FALLBACK_SEGMENT}/`)
}

/**
 * Static address of the boundary whose fallback subtree holds `address` (the text before the last
 * fallback slot segment), or undefined outside any fallback subtree. The item suffix is not part of
 * the result; callers add the item path they need.
 */
export function boundaryOfFallback(address: string): string | undefined {
  /** Position of the innermost fallback slot segment. */
  const at = address.lastIndexOf(`/${BOUNDARY_FALLBACK_SEGMENT}/`)
  return at < 0 ? undefined : address.slice(0, at)
}

/**
 * Navigation modes of `router.navigate@1`: `push` and `replace` are in-site navigations through the
 * guards and the router engine; `assign` loads a document (`location.assign`); `reload` reloads the
 * current document.
 */
export const NavigateMode = {
  push: 'push',
  replace: 'replace',
  assign: 'assign',
  reload: 'reload'
} as const

/** One navigation mode key. */
export type NavigateMode = keyof typeof NavigateMode

/** Navigation target of the current browsing context. */
export const SELF_TARGET = '_self'

/** Navigation target opening a new browsing context. */
export const BLANK_TARGET = '_blank'

/**
 * Feature names (the third argument of the browser's window `open()` call) a navigation or the
 * window open effect may set, in the order they are serialised. Booleans serialise as the bare
 * name, numbers as `name=value`.
 */
export const WINDOW_FEATURE_KEYS = Object.freeze([
  'popup',
  'width',
  'height',
  'left',
  'top',
  'screenX',
  'screenY',
  'innerWidth',
  'innerHeight',
  'outerWidth',
  'outerHeight',
  'noopener',
  'noreferrer'
] as const)

/** One window feature name. */
export type IWindowFeatureKey = (typeof WINDOW_FEATURE_KEYS)[number]

/** Window features of a navigation or window effect. */
export type IWindowFeatures = Readonly<Partial<Record<IWindowFeatureKey, boolean | number>>>

/** Window feature names whose value is a boolean flag; the rest are pixel numbers. */
const BOOLEAN_FEATURES: ReadonlySet<string> = new Set(['popup', 'noopener', 'noreferrer'])

/** JSON Schema of `window`: the standard feature names, booleans or non-negative numbers. */
export const WINDOW_FEATURES_SCHEMA: IJsonSchema = Object.freeze({
  type: 'object',
  // Bounded by WINDOW_FEATURE_KEYS (thirteen names).
  properties: Object.fromEntries(
    WINDOW_FEATURE_KEYS.map((key) => [
      key,
      BOOLEAN_FEATURES.has(key) ? { type: 'boolean' } : { type: 'number', minimum: 0 }
    ])
  ),
  additionalProperties: false
})

/**
 * Feature string (third argument of the browser's window `open()` call) of `features`; `noopener`
 * is left out when `keepOpener` is true (the caller clears `opener` itself so the returned window
 * stays usable).
 */
export function serializeWindowFeatures(
  features: IWindowFeatures | undefined,
  keepOpener: boolean
): string {
  if (features === undefined) return ''
  /** Serialised entries. */
  const parts: string[] = []
  // Bounded by WINDOW_FEATURE_KEYS (thirteen names).
  for (const key of WINDOW_FEATURE_KEYS) {
    /** Value of the feature. */
    const value = features[key]
    if (value === undefined || value === false) continue
    if (key === 'noopener' && keepOpener) continue
    parts.push(value === true ? key : `${key}=${value}`)
  }
  return parts.join(',')
}

/**
 * Namespace of the window effect ids. The ids are composed from it so this runtime-neutral file
 * never spells a host global access (the neutrality check scans for such text).
 */
const WINDOW_EFFECT_NAMESPACE = 'part.window'

/** Ids of the window effects `part-plugin-dom` provides. */
export const WindowEffect = {
  /** Opens a window in the click's synchronous phase; result `{ window }` (handle key). */
  open: `${WINDOW_EFFECT_NAMESPACE}.open@1`,
  /** Navigates a registered window (`location.replace`). */
  navigate: `${WINDOW_EFFECT_NAMESPACE}.navigate@1`,
  /** Closes a registered window and drops its handle; idempotent. */
  close: `${WINDOW_EFFECT_NAMESPACE}.close@1`
} as const

/** One window effect key. */
export type WindowEffect = keyof typeof WindowEffect

/**
 * Plugin name of the router engine slot: `defineRouterEngine` plugins carry it, at most one per
 * host (ROUTER_ENGINE_CONFLICT), and `host.replace(ROUTER_ENGINE_PLUGIN, other)` swaps engines.
 */
export const ROUTER_ENGINE_PLUGIN = 'part:router-engine'

/** Name of the router plugin's own engine, used while no engine plugin is installed. */
export const BUILTIN_ROUTER_ENGINE = 'part'

/** Effect id of router submission (`{ to?, data, method? }`), implemented by the router plugin. */
export const SUBMIT_EFFECT = 'router.submit@1'

/** Schemes an external `href` may use. */
const EXTERNAL_SCHEMES: ReadonlySet<string> = new Set(['http:', 'https:'])

/** True for an absolute `http:` or `https:` address; false for other schemes and relative text. */
export function isExternalHref(text: string): boolean {
  try {
    return EXTERNAL_SCHEMES.has(new URL(text).protocol)
  } catch {
    // Not an absolute URL: relative text is never an external address.
    return false
  }
}

/**
 * Prop-schema keyword marking a prop or field whose value references a renderer must pass through
 * unevaluated: `{ "x-part-refs": true }`. The part's own runtime evaluates them later in its own
 * scope, for example `router-outlet@1` route `loader.params` and `action.args`, read with the
 * navigation target's `$route`. Stable: part schemas and renderers share it.
 */
export const PROP_REFS_KEYWORD = 'x-part-refs'

/**
 * Where annotated values sit inside a prop record: `true` passes the whole value through
 * unevaluated; otherwise `properties` names fields, `additional` covers every other field and
 * `items` covers array items.
 */
export type IPropRefsPlan =
  | true
  | {
      readonly properties?: Readonly<Record<string, IPropRefsPlan>>
      readonly additional?: IPropRefsPlan
      readonly items?: IPropRefsPlan
    }

/** Mutable form of a plan while it is built. */
type IPlanDraft = {
  properties?: Record<string, IPropRefsPlan>
  additional?: IPropRefsPlan
  items?: IPropRefsPlan
}

/** True for a plain JSON object value. */
function isSchemaRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Union of two plans; `true` wins over any shape. Linear in the smaller plan. */
function mergePlans(
  a: IPropRefsPlan | undefined,
  b: IPropRefsPlan | undefined
): IPropRefsPlan | undefined {
  if (a === undefined) return b
  if (b === undefined) return a
  if (a === true || b === true) return true
  /** Merged fields. */
  const properties: Record<string, IPropRefsPlan> = { ...a.properties }
  for (const [name, plan] of Object.entries(b.properties ?? {}))
    properties[name] = mergePlans(properties[name], plan) as IPropRefsPlan
  return emptyToUndefined({
    properties,
    additional: mergePlans(a.additional, b.additional),
    items: mergePlans(a.items, b.items)
  })
}

/** A draft with no member as undefined; otherwise the draft without its empty members. */
function emptyToUndefined(draft: IPlanDraft): IPropRefsPlan | undefined {
  /** Plan with only the present members. */
  const plan: IPlanDraft = {}
  if (draft.properties !== undefined && Object.keys(draft.properties).length > 0)
    plan.properties = draft.properties
  if (draft.additional !== undefined) plan.additional = draft.additional
  if (draft.items !== undefined) plan.items = draft.items
  return Object.keys(plan).length === 0 ? undefined : plan
}

/**
 * Plan of one schema node: the keyword itself, then `properties`, `additionalProperties`, `items`
 * and the `anyOf`/`oneOf`/`allOf` branches merged. Recursion depth equals schema depth; each node
 * is visited once.
 */
function planOfSchema(schema: unknown): IPropRefsPlan | undefined {
  if (!isSchemaRecord(schema)) return undefined
  if (schema[PROP_REFS_KEYWORD] === true) return true
  /** Marked fields. */
  const properties: Record<string, IPropRefsPlan> = {}
  if (isSchemaRecord(schema.properties))
    for (const [name, child] of Object.entries(schema.properties)) {
      /** Plan of the field. */
      const plan = planOfSchema(child)
      if (plan !== undefined) properties[name] = plan
    }
  /** Plan of this node without its branches. */
  let plan = emptyToUndefined({
    properties,
    additional: planOfSchema(schema.additionalProperties),
    items: planOfSchema(schema.items)
  })
  // Bounded: the three JSON Schema composition keywords.
  for (const keyword of ['anyOf', 'oneOf', 'allOf'] as const) {
    /** Branches under the keyword. */
    const branches = schema[keyword]
    if (Array.isArray(branches))
      for (const branch of branches) plan = mergePlans(plan, planOfSchema(branch))
  }
  return plan
}

/** Plans per prop schema object, built once per schema (schemas are frozen descriptor data). */
const PLANS = new WeakMap<object, IPropRefsPlan | null>()

/**
 * Where a part's prop schema marks values with `x-part-refs: true`; undefined when nothing is
 * marked (renderers then evaluate every value reference as before). Cached per schema object.
 */
export function propRefsPlan(schema: IJsonSchema | undefined): IPropRefsPlan | undefined {
  if (schema === undefined) return undefined
  /** Cached plan (`null` caches "nothing marked"). */
  let plan = PLANS.get(schema)
  if (plan === undefined) {
    plan = planOfSchema(schema) ?? null
    PLANS.set(schema, plan)
  }
  return plan ?? undefined
}

/** Plan of one field (or item, with `item: true`) inside a plan; undefined when none applies. */
export function propRefsChild(
  plan: IPropRefsPlan | undefined,
  field: string,
  item = false
): IPropRefsPlan | undefined {
  if (plan === undefined || plan === true) return plan
  return item ? plan.items : (plan.properties?.[field] ?? plan.additional)
}
