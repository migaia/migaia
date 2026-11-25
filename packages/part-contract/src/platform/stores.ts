import type { IBlueprint, ICatalogView, IPartNode } from '../types.ts'
import {
  locatedReferences,
  nodeReferences,
  type IDefinitionReference,
  type IReferenceSink,
  type ReferenceKind
} from './references.ts'

/**
 * Namespaces served by every host's default store. They are always registered, never listed in a
 * capability manifest and never reported by `collectStores`.
 */
export const DEFAULT_STATE_NAMESPACES: readonly string[] = Object.freeze([
  'page',
  'section',
  'part'
])

/** Default namespaces as a set for O(1) membership checks. */
const DEFAULT_SET: ReadonlySet<string> = new Set(DEFAULT_STATE_NAMESPACES)

/** First `.`-separated segment of a state path. */
export function stateNamespaceOf(path: string): string {
  /** Position of the first separator, or -1. */
  const dot = path.indexOf('.')
  return dot < 0 ? path : path.slice(0, dot)
}

/**
 * Catalog view without definitions, used where the store walk needs a view for the shared node
 * extraction (event sources are definition references and are ignored here).
 */
const EMPTY_VIEW: ICatalogView = Object.freeze({
  get: () => undefined,
  majors: () => [],
  writesFor: () => [],
  all: () => []
})

/** Walk state of `collectStores`: namespaces found in first-occurrence order and pending nodes. */
class StoreWalk implements IReferenceSink {
  /** Non-default namespaces found so far. */
  readonly found = new Set<string>()
  /** Pending nodes of the breadth-first walk. */
  readonly pending: IPartNode[] = []

  /** Records the namespace of a state reference that is not a default namespace. */
  add(kind: ReferenceKind, id: string): void {
    if (kind === 'state' && !DEFAULT_SET.has(id)) this.found.add(id)
  }
}

/** Records one node's state references and queues its child nodes. */
function visitStoreNode(walk: StoreWalk, node: IPartNode): void {
  nodeReferences(walk, node, undefined, EMPTY_VIEW)
  for (const nodes of Object.values(node.facets?.slots ?? {})) walk.pending.push(...nodes)
  for (const child of node.children ?? []) walk.pending.push(child)
  if (node.template !== undefined) walk.pending.push(node.template.node)
}

/**
 * Every non-default state namespace the blueprints bind (`$state` paths in layer values, resource
 * parameters, template rows, motion `state` bindings, conditions and args), in first-occurrence
 * order, each once. Registration is not checked: delivery compares the result with a client's
 * manifest. Each node is visited once.
 *
 * With `{ located: true }` the result is every `state` reference with its location and full
 * `statePath`, default namespaces (`page`, `section`, `part`) included, in document order.
 */
export function collectStores(blueprints: readonly IBlueprint[]): string[]
export function collectStores(
  blueprints: readonly IBlueprint[],
  options: { readonly located: true }
): readonly IDefinitionReference[]
export function collectStores(
  blueprints: readonly IBlueprint[],
  options?: { readonly located: true }
): string[] | readonly IDefinitionReference[] {
  if (options?.located === true)
    return locatedReferences(blueprints, EMPTY_VIEW).filter((ref) => ref.kind === 'state')
  /** Walk state shared by the visit helpers. */
  const walk = new StoreWalk()
  for (const blueprint of blueprints) {
    walk.pending.push(blueprint.root)
    for (let cursor = 0; cursor < walk.pending.length; cursor += 1)
      visitStoreNode(walk, walk.pending[cursor] as IPartNode)
    walk.pending.length = 0
  }
  return [...walk.found]
}

/** True for a namespace every host serves without registration. */
export function isDefaultStateNamespace(namespace: string): boolean {
  return DEFAULT_SET.has(namespace)
}
