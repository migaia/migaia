/**
 * Asset references: `asset:<hash>` prop values, their grammar and the pure rewrite to URLs used
 * before rendering and before pushing patches to a connected canvas.
 */
import { isRecord } from '../record.ts'
import type { IBlueprint, IJsonPatchOperation, IPartFacets, IPartNode } from '../types.ts'

/** Prefix of an asset reference value. */
const ASSET_PREFIX = 'asset:'

/**
 * JSON Schema `pattern` of an asset reference: `asset:` and a content hash (`sha256-` plus 43
 * base64url characters). The whole value must match; references inside longer text do not count.
 */
export const ASSET_REF_PATTERN = '^asset:sha256-[A-Za-z0-9_-]{43}$'

/** Compiled asset reference grammar. */
const ASSET_REF = new RegExp(ASSET_REF_PATTERN, 'u')

/** Layers whose top-level values may hold asset references; fixed size four. */
export const ASSET_LAYERS: readonly (keyof IPartFacets)[] = ['props', 'attrs', 'style', 'data']

/** Layer names as a set. */
const ASSET_LAYER_SET: ReadonlySet<string> = new Set(ASSET_LAYERS)

/** Hash named by an asset reference, or `undefined` when the text is not one. */
export function parseAssetRef(text: string): string | undefined {
  return ASSET_REF.test(text) ? text.slice(ASSET_PREFIX.length) : undefined
}

/** Asset reference of a content hash; the inverse of `parseAssetRef` for valid hashes. */
export function formatAssetRef(hash: string): string {
  return `${ASSET_PREFIX}${hash}`
}

/** Rewrites one layer object; returns the same object when nothing changed. */
function rewriteLayer(
  layer: Readonly<Record<string, unknown>>,
  urlOf: (hash: string) => string
): Readonly<Record<string, unknown>> {
  /** Copy made on the first change. */
  let copy: Record<string, unknown> | undefined
  for (const [key, value] of Object.entries(layer)) {
    /** Hash of the value when it is a reference. */
    const hash = typeof value === 'string' ? parseAssetRef(value) : undefined
    if (hash === undefined) continue
    copy ??= { ...layer }
    copy[key] = urlOf(hash)
  }
  return copy ?? layer
}

/** Rewrites the asset layers of a facets object; returns the same object when nothing changed. */
function rewriteFacets(facets: IPartFacets, urlOf: (hash: string) => string): IPartFacets {
  /** Copy made on the first change. */
  let copy: Record<string, unknown> | undefined
  for (const layer of ASSET_LAYERS) {
    /** Layer value. */
    const value = facets[layer]
    if (!isRecord(value)) continue
    /** Rewritten layer. */
    const next = rewriteLayer(value, urlOf)
    if (next === value) continue
    copy ??= { ...facets }
    copy[layer] = next
  }
  /** Rewritten slot members. */
  const slots = facets.slots === undefined ? undefined : rewriteSlots(facets.slots, urlOf)
  if (slots !== facets.slots) {
    copy ??= { ...facets }
    copy.slots = slots
  }
  return (copy as IPartFacets | undefined) ?? facets
}

/** Rewrites slot member lists; returns the same object when nothing changed. */
function rewriteSlots(
  slots: Readonly<Record<string, readonly IPartNode[]>>,
  urlOf: (hash: string) => string
): Readonly<Record<string, readonly IPartNode[]>> {
  /** Copy made on the first change. */
  let copy: Record<string, readonly IPartNode[]> | undefined
  for (const [name, members] of Object.entries(slots)) {
    /** Rewritten members. */
    const next = rewriteNodes(members, urlOf)
    if (next === members) continue
    copy ??= { ...slots }
    copy[name] = next
  }
  return copy ?? slots
}

/** Rewrites a node list; returns the same array when nothing changed. */
function rewriteNodes(
  nodes: readonly IPartNode[],
  urlOf: (hash: string) => string
): readonly IPartNode[] {
  /** Copy made on the first change. */
  let copy: IPartNode[] | undefined
  nodes.forEach((node, index) => {
    /** Rewritten node. */
    const next = rewriteNode(node, urlOf)
    if (next === node) return
    copy ??= [...nodes]
    copy[index] = next
  })
  return copy ?? nodes
}

/**
 * Rewrites one node and its subtree (children, slots, template node); untouched subtrees are
 * shared. Recursion depth equals the tree depth; each node is visited once.
 */
function rewriteNode(node: IPartNode, urlOf: (hash: string) => string): IPartNode {
  /** Rewritten pieces. */
  const facets = node.facets === undefined ? undefined : rewriteFacets(node.facets, urlOf)
  const children = node.children === undefined ? undefined : rewriteNodes(node.children, urlOf)
  const templateNode =
    node.template === undefined ? undefined : rewriteNode(node.template.node, urlOf)
  if (facets === node.facets && children === node.children && templateNode === node.template?.node)
    return node
  /** Copy of the node carrying the rewritten pieces. */
  const copy: Record<string, unknown> = { ...node }
  if (facets !== undefined) copy.facets = facets
  if (children !== undefined) copy.children = children
  if (node.template !== undefined) copy.template = { ...node.template, node: templateNode }
  return copy as IPartNode
}

/**
 * Copy of a blueprint with every asset reference replaced by `urlOf(hash)`; untouched subtrees keep
 * their identity and the input is not modified. One pass, linear in the blueprint size.
 */
export function rewriteAssetRefs(
  blueprint: IBlueprint,
  urlOf: (hash: string) => string
): IBlueprint {
  /** Rewritten root. */
  const root = rewriteNode(blueprint.root, urlOf)
  return root === blueprint.root ? blueprint : { ...blueprint, root }
}

/** Last pointer tokens of a patch path, unescaped. */
function tokensOf(path: string): string[] {
  return path
    .split('/')
    .slice(1)
    .map((token) => token.replace(/~1/g, '/').replace(/~0/g, '~'))
}

/** Rewrites a patch value by the position its path names: a whole node, a layer, or a layer value. */
function rewriteValue(path: string, value: unknown, urlOf: (hash: string) => string): unknown {
  /** Path tokens. */
  const tokens = tokensOf(path)
  /** Token before the last one and the last one. */
  const last = tokens[tokens.length - 1]
  const parent = tokens[tokens.length - 2]
  if (typeof value === 'string' && parent !== undefined && ASSET_LAYER_SET.has(parent)) {
    /** Hash when the value is a reference. */
    const hash = parseAssetRef(value)
    return hash === undefined ? value : urlOf(hash)
  }
  if (!isRecord(value)) return value
  if (last !== undefined && ASSET_LAYER_SET.has(last) && parent === 'facets')
    return rewriteLayer(value, urlOf)
  if (last === 'facets') return rewriteFacets(value as IPartFacets, urlOf)
  if (typeof value.tag === 'string') return rewriteNode(value as IPartNode, urlOf)
  return value
}

/**
 * Rewrites the values of `add` and `replace` operations with the same rule as `rewriteAssetRefs`,
 * by the layer each operation's path addresses; other operations are kept as they are. The input is
 * not modified; the work is linear in the total size of the operation values.
 */
export function rewriteAssetRefsInOps(
  ops: readonly IJsonPatchOperation[],
  urlOf: (hash: string) => string
): readonly IJsonPatchOperation[] {
  return ops.map((op) => {
    if (op.op !== 'add' && op.op !== 'replace') return op
    /** Rewritten value. */
    const value = rewriteValue(op.path, op.value, urlOf)
    return value === op.value ? op : { ...op, value }
  })
}
