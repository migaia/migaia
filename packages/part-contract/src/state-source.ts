/**
 * Source classes of the values metadata reads: which kind of owner a value comes from. A state
 * namespace declares its class when it is registered; the reference keys that do not name a
 * namespace carry a fixed class. The class decides who may write (`props` and `resource` are
 * read-only, `signals` is written only by the owning part's own effects, `context` writes keep the
 * effect `state` grants) and how editors group binding candidates.
 */
import type { IStoreDescriptor } from './types.ts'

/**
 * Source classes. `context` is state shared by a page or an app (built-in `page` and `section`, an
 * external store, `$route`); `signals` is state owned by one part instance (built-in `part`);
 * `props` are values a caller hands in (`$prop` of a fragment, `$item` of a template); `resource`
 * is a resource snapshot (`$resource`). Fixed four values.
 */
export const StateSource = {
  context: 'context',
  signals: 'signals',
  props: 'props',
  resource: 'resource'
} as const

/** One source class. */
export type StateSource = keyof typeof StateSource

/** Classes a state namespace may declare: the two writable ones. */
export type IStoreSource = typeof StateSource.context | typeof StateSource.signals

/** Classes in display order (editors group candidates in this order); fixed four entries. */
export const STATE_SOURCE_ORDER: readonly StateSource[] = Object.freeze([
  StateSource.context,
  StateSource.signals,
  StateSource.props,
  StateSource.resource
])

/** Classes of the built-in namespaces served by the default store; fixed three entries. */
export const DEFAULT_STATE_SOURCES: Readonly<Record<string, IStoreSource>> = Object.freeze({
  page: StateSource.context,
  section: StateSource.context,
  part: StateSource.signals
})

/**
 * Fixed classes of the reference keys that do not name a state namespace: `$prop` (fragment caller
 * value) and `$item` (current template item) are `props`, `$resource` is `resource`, `$route` is
 * `context`, `$hook` (a node hook result) is `signals`. `$state` takes the class of its namespace.
 * Fixed five entries.
 */
export const REFERENCE_SOURCES: Readonly<Record<string, StateSource>> = Object.freeze({
  $prop: StateSource.props,
  $item: StateSource.props,
  $resource: StateSource.resource,
  $route: StateSource.context,
  $hook: StateSource.signals,
  $t: StateSource.context
})

/** True for a class a state namespace may declare (`context` or `signals`). */
export function isStoreSource(value: unknown): value is IStoreSource {
  return value === StateSource.context || value === StateSource.signals
}

/** True for a class metadata may write to; `props` and `resource` are read-only. */
export function isWritableSource(source: StateSource): boolean {
  return isStoreSource(source)
}

/**
 * Class of a state namespace: the built-in class of `page`, `section` and `part`, otherwise the
 * class the registered store declares in `stores`; undefined when the namespace is unknown.
 */
export function stateSourceOf(
  namespace: string,
  stores: readonly IStoreDescriptor[] = []
): StateSource | undefined {
  if (Object.hasOwn(DEFAULT_STATE_SOURCES, namespace)) return DEFAULT_STATE_SOURCES[namespace]
  for (const store of stores) if (store.namespace === namespace) return store.source
  return undefined
}

/**
 * Class of a value reference: the fixed class of its key, or for `$state` the class of the path's
 * namespace (a path given as segments uses its first segment when that is a string). Undefined for
 * keys without a class (`$derive`, `$event`, chain results) and for unknown namespaces.
 */
export function referenceSource(
  ref: unknown,
  stores: readonly IStoreDescriptor[] = []
): StateSource | undefined {
  if (typeof ref !== 'object' || ref === null) return undefined
  for (const key of Object.keys(ref)) {
    if (Object.hasOwn(REFERENCE_SOURCES, key)) return REFERENCE_SOURCES[key]
    if (key === '$state') return stateSourceOf(namespaceOfPath(Reflect.get(ref, key)), stores)
  }
  return undefined
}

/** Namespace of a dot path or of a segment list's first string segment; '' otherwise. */
function namespaceOfPath(path: unknown): string {
  /** Leading text of the path. */
  const head = Array.isArray(path) ? path[0] : path
  if (typeof head !== 'string') return ''
  /** Position of the first separator, or -1. */
  const dot = head.indexOf('.')
  return dot < 0 ? head : head.slice(0, dot)
}
