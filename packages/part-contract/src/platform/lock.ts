import { splitDescriptorId } from '../descriptor-id.ts'
import { PartContractErrorCode } from '../error-code.ts'
import { PartContractErrorText } from '../error-text.ts'
import { createPartContractError } from '../errors.ts'
import type { IBlueprint, ICatalogView, IDescriptor, IPartNode } from '../types.ts'
import {
  locatedReferences,
  nodeReferences,
  type IDefinitionReference,
  type IReferenceSink,
  type ReferenceKind
} from './references.ts'

/** Kinds of definitions a remote module may export; the only kinds remote code can supply. */
export const RemoteExportKind = {
  enhancer: 'enhancer',
  effect: 'effect',
  derive: 'derive',
  resource: 'resource',
  /** A `defineHook` definition (restricted tier, no `deps`). */
  hook: 'hook',
  /** A `defineReducer` definition (restricted tier, no `deps`). */
  reducer: 'reducer'
} as const

/** One remote export kind. */
export type RemoteExportKind = keyof typeof RemoteExportKind

/**
 * Kinds of online definitions that carry no code: their descriptor ships in `snapshot.descriptors`
 * and `lock.data` references it.
 */
export const DataDefinitionKind = {
  fragment: 'fragment',
  model: 'model',
  'motion-preset': 'motion-preset',
  /** Interface table: HTTP operations the host turns into resources and write effects. */
  'http-api': 'http-api'
} as const

/** One data definition kind. */
export type DataDefinitionKind = keyof typeof DataDefinitionKind

/** Reference to one online data definition: id, kind and the content hash of its revision. */
export type IDataDefinitionRef = {
  readonly id: string
  readonly kind: DataDefinitionKind
  readonly revision: string
}

/**
 * JSON Schema `pattern` of content hashes (`hashBytes` output): `sha256-` and 43 base64url
 * characters. Revision, checkpoint and snapshot ids use it.
 */
export const CONTENT_HASH_PATTERN = '^sha256-[A-Za-z0-9_-]{43}$'

/** Compiled content hash grammar. */
const CONTENT_HASH = new RegExp(CONTENT_HASH_PATTERN, 'u')

/** True when the text has the content hash form. */
export function isContentHash(text: string): boolean {
  return CONTENT_HASH.test(text)
}

/**
 * Reference to one built remote module carried by a snapshot. `name` is the source path relative to
 * the remote-module root and stays stable across versions; `id` is the content hash of the built
 * bytes (`sha256-<base64url>`); `integrity` is their SRI value (`sha384-<base64>`); `url` is
 * relative to the catalog project root (`m/<file>` or `drafts/m/<file>`). The reference carries no
 * trust tier: the client application decides tiers and grants.
 */
export type IRemoteModuleRef = {
  readonly name: string
  readonly id: string
  readonly url: string
  readonly integrity: string
  readonly exports: readonly { readonly id: string; readonly kind: RemoteExportKind }[]
}

/**
 * Lock of one version: the blueprints it carries with the hash of each blueprint file, every
 * definition id the blueprints reference (first-occurrence order, each once) and the remote modules
 * shipped with it.
 */
export type IPartLock = {
  readonly format: 1
  readonly project: string
  readonly tag: string
  readonly blueprints: readonly {
    readonly id: string
    readonly version: number
    readonly hash: string
  }[]
  readonly definitions: readonly string[]
  readonly modules: readonly IRemoteModuleRef[]
  /** Online data definitions shipped with the snapshot; optional, `format` stays 1. */
  readonly data?: readonly IDataDefinitionRef[]
}

/**
 * Version snapshot: the lock, the blueprints and the descriptors of every referenced definition (no
 * code). The bytes of its `snapshot.json` file identify the version (`hashBytes` of them).
 */
export type IPartSnapshot = {
  readonly lock: IPartLock
  readonly blueprints: readonly IBlueprint[]
  readonly descriptors: readonly IDescriptor[]
}

/** One path segment of a module name: letters, digits, `_`, `.`, `-`, not starting with `.` or `-`. */
const MODULE_NAME_SEGMENT = /^[A-Za-z0-9_][A-Za-z0-9_.-]*$/

/** Module names end in a TypeScript source extension. */
const MODULE_NAME_EXTENSION = /\.tsx?$/

/**
 * True when `name` is a safe module name: `/`-separated segments matching
 * `[A-Za-z0-9_][A-Za-z0-9_.-]*`, none of them `.` or `..`, no leading `/`, ending in `.ts` or
 * `.tsx`. Catalog changesets, CLI write-back and `parseSnapshot` use it to refuse path traversal.
 */
export function isModuleName(name: string): boolean {
  if (!MODULE_NAME_EXTENSION.test(name)) return false
  for (const segment of name.split('/'))
    if (segment === '.' || segment === '..' || !MODULE_NAME_SEGMENT.test(segment)) return false
  return true
}

/** Encodes bytes as base64url without padding. */
function base64Url(bytes: Uint8Array): string {
  /** Binary string of the bytes; one character per byte. */
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/**
 * SHA-256 of `bytes` as `sha256-<base64url>`, via Web Crypto. The snapshot hash is this value of
 * the `snapshot.json` bytes; every party hashes the exact bytes it holds, without normalization.
 */
export async function hashBytes(bytes: Uint8Array): Promise<string> {
  /**
   * Web Crypto digest API. Only modern hosts are supported; where it is missing the call below
   * fails with the platform's own TypeError.
   */
  const subtle = globalThis.crypto?.subtle as NonNullable<
    NonNullable<typeof globalThis.crypto>['subtle']
  >
  /** Digest bytes, computed over a copy so a shared or offset view hashes exactly its bytes. */
  const digest = new Uint8Array(await subtle.digest('SHA-256', bytes.slice().buffer))
  return `sha256-${base64Url(digest)}`
}

/**
 * Walk state of `collectDefinitions`: ids found so far (insertion order is first occurrence),
 * fragment ids whose bodies were already walked, the catalog consulted for fragments, and the
 * pending node queue. It is also the sink of each node's references.
 */
class CollectState implements IReferenceSink {
  /** Ids found so far in first-occurrence order. */
  readonly found = new Set<string>()
  /** Fragment ids whose bodies were queued. */
  readonly walkedFragments = new Set<string>()
  /** Pending nodes of the breadth-first walk. */
  readonly pending: IPartNode[] = []
  /** Catalog consulted for fragment bodies, relations and enhancers. */
  readonly catalog: ICatalogView

  /** Captures the catalog of the walk. */
  constructor(catalog: ICatalogView) {
    this.catalog = catalog
  }

  /** Records a definition reference; state namespaces and asset hashes are not definitions. */
  add(kind: ReferenceKind, id: string): void {
    if (kind !== 'state' && kind !== 'asset') this.found.add(id)
  }
}

/** Records one node's references and queues its child nodes; each node is visited once. */
function visitNode(state: CollectState, node: IPartNode): void {
  /** Descriptor of the tag, to expand fragment bodies once. */
  const descriptor = state.catalog.get(node.tag)
  if (descriptor?.fragment !== undefined && !state.walkedFragments.has(node.tag)) {
    state.walkedFragments.add(node.tag)
    state.pending.push(descriptor.fragment.node)
  }
  nodeReferences(state, node, undefined, state.catalog)
  for (const nodes of Object.values(node.facets?.slots ?? {})) state.pending.push(...nodes)
  for (const child of node.children ?? []) state.pending.push(child)
  if (node.template !== undefined) state.pending.push(node.template.node)
}

/** Adds model relation targets of every found model, following relations transitively, once each. */
function addModelRelations(state: CollectState): void {
  /** Ids to inspect, walked with a cursor so the list grows without re-scanning. */
  const queue = [...state.found]
  for (let cursor = 0; cursor < queue.length; cursor += 1) {
    /** Relations of the model at the cursor, when it is one. */
    const relations = state.catalog.get(queue[cursor] as string)?.model?.relations ?? {}
    for (const relation of Object.values(relations)) {
      if (state.found.has(relation.target)) continue
      state.found.add(relation.target)
      queue.push(relation.target)
    }
  }
}

/** Adds every enhancer whose `targets` name a part found so far; one pass over the catalog. */
function addEnhancers(state: CollectState): void {
  /** Part names (without major) referenced by the blueprints. */
  const names = new Set<string>()
  for (const id of state.found) names.add(splitDescriptorId(id).name)
  for (const descriptor of state.catalog.all()) {
    if (descriptor.kind !== 'enhancer' || state.found.has(descriptor.id)) continue
    if ((descriptor.targets ?? []).some((target) => names.has(target)))
      state.found.add(descriptor.id)
  }
}

/**
 * Every definition id the blueprints reference: node tags, fragment bodies (each fragment once),
 * event handlers, chain steps and modifiers, event sources, `$derive` and `$resource` bindings
 * (layer values, conditions, args, motion `state` bindings, template rows), model relation targets,
 * and enhancers targeting a referenced part. First-occurrence order of a breadth-first walk, each
 * id once; each node is visited once.
 *
 * With `{ located: true }` the result is every reference written on a node with its blueprint,
 * address and JSON Pointer, in depth-first document order; fragment bodies, model relations and
 * enhancers are not node references and are not reported, and `state` references are left to
 * `collectStores`.
 */
export function collectDefinitions(
  blueprints: readonly IBlueprint[],
  catalog: ICatalogView
): string[]
export function collectDefinitions(
  blueprints: readonly IBlueprint[],
  catalog: ICatalogView,
  options: { readonly located: true }
): readonly IDefinitionReference[]
export function collectDefinitions(
  blueprints: readonly IBlueprint[],
  catalog: ICatalogView,
  options?: { readonly located: true }
): string[] | readonly IDefinitionReference[] {
  if (options?.located === true)
    return locatedReferences(blueprints, catalog).filter((ref) => ref.kind !== 'state')
  /** Walk state shared by the visit helpers. */
  const state = new CollectState(catalog)
  for (const blueprint of blueprints) {
    state.pending.push(blueprint.root)
    for (let cursor = 0; cursor < state.pending.length; cursor += 1)
      visitNode(state, state.pending[cursor] as IPartNode)
    state.pending.length = 0
  }
  addModelRelations(state)
  addEnhancers(state)
  return [...state.found]
}

/** Throws SNAPSHOT_INVALID for the first problem at `pointer`. */
function invalid(pointer: string, reason: string): never {
  throw createPartContractError(
    PartContractErrorCode.snapshotInvalid,
    PartContractErrorText.snapshotInvalid(pointer, reason),
    { pointer, reason }
  )
}

/** True for a non-null, non-array object. */
function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Fixed reasons reported on `cause` for snapshot shape problems. */
export const SnapshotInvalidReason = {
  json: 'not UTF-8 JSON',
  object: 'must be an object',
  array: 'must be an array',
  string: 'must be a string',
  format: 'must be 1',
  moduleName: 'must be a relative .ts or .tsx path without . or .. segments',
  exportKind: 'must be enhancer, effect, derive or resource',
  dataKind: 'must be fragment, model or motion-preset',
  hash: 'must be a sha256- content hash',
  dataDuplicate: 'must not repeat an earlier data definition id',
  dataDescriptor: 'must match a descriptor with the same id and kind'
} as const

/** Checks that `value[key]` is a string, reporting at `pointer/key`. */
function requireString(value: Record<string, unknown>, key: string, pointer: string): void {
  if (typeof value[key] !== 'string') invalid(`${pointer}/${key}`, SnapshotInvalidReason.string)
}

/** Checks that `value[key]` is an array and returns it, reporting at `pointer/key`. */
function requireArray(value: Record<string, unknown>, key: string, pointer: string): unknown[] {
  /** Field value. */
  const field = value[key]
  if (!Array.isArray(field)) return invalid(`${pointer}/${key}`, SnapshotInvalidReason.array)
  return field
}

/** Checks one remote module reference at `pointer`. */
function checkModule(module: unknown, pointer: string): void {
  if (!isObject(module)) return invalid(pointer, SnapshotInvalidReason.object)
  for (const key of ['name', 'id', 'url', 'integrity']) requireString(module, key, pointer)
  if (!isModuleName(module.name as string))
    invalid(`${pointer}/name`, SnapshotInvalidReason.moduleName)
  /** Exports list. */
  const exports = requireArray(module, 'exports', pointer)
  for (let index = 0; index < exports.length; index += 1) {
    /** One export entry. */
    const entry = exports[index]
    if (!isObject(entry))
      return invalid(`${pointer}/exports/${index}`, SnapshotInvalidReason.object)
    requireString(entry, 'id', `${pointer}/exports/${index}`)
    if (!Object.hasOwn(RemoteExportKind, entry.kind as string))
      invalid(`${pointer}/exports/${index}/kind`, SnapshotInvalidReason.exportKind)
  }
}

/**
 * Checks `lock.data`: an array of `{ id, kind, revision }` with known kinds, hash revisions, unique
 * ids and a descriptor of the same id and kind in `descriptors`. One pass; descriptors are indexed
 * once.
 */
function checkData(data: unknown, descriptors: unknown): void {
  if (data === undefined) return
  if (!Array.isArray(data)) return invalid('/lock/data', SnapshotInvalidReason.array)
  /** Descriptor kinds by id. */
  const kinds = new Map<string, unknown>()
  for (const descriptor of Array.isArray(descriptors) ? descriptors : [])
    if (isObject(descriptor) && typeof descriptor.id === 'string')
      kinds.set(descriptor.id, descriptor.kind)
  /** Ids seen so far. */
  const seen = new Set<string>()
  for (let index = 0; index < data.length; index += 1) {
    /** Pointer and value of the entry. */
    const pointer = `/lock/data/${index}`
    const entry = data[index]
    if (!isObject(entry)) return invalid(pointer, SnapshotInvalidReason.object)
    for (const key of ['id', 'kind', 'revision']) requireString(entry, key, pointer)
    if (!Object.hasOwn(DataDefinitionKind, entry.kind as string))
      invalid(`${pointer}/kind`, SnapshotInvalidReason.dataKind)
    if (!isContentHash(entry.revision as string))
      invalid(`${pointer}/revision`, SnapshotInvalidReason.hash)
    if (seen.has(entry.id as string)) invalid(`${pointer}/id`, SnapshotInvalidReason.dataDuplicate)
    seen.add(entry.id as string)
    if (kinds.get(entry.id as string) !== entry.kind)
      invalid(`${pointer}/id`, SnapshotInvalidReason.dataDescriptor)
  }
}

/** Checks the lock object at `/lock`. */
function checkLock(lock: unknown): void {
  if (!isObject(lock)) return invalid('/lock', SnapshotInvalidReason.object)
  if (lock.format !== 1) invalid('/lock/format', SnapshotInvalidReason.format)
  requireString(lock, 'project', '/lock')
  requireString(lock, 'tag', '/lock')
  requireArray(lock, 'blueprints', '/lock')
  requireArray(lock, 'definitions', '/lock')
  /** Module references. */
  const modules = requireArray(lock, 'modules', '/lock')
  for (let index = 0; index < modules.length; index += 1)
    checkModule(modules[index], `/lock/modules/${index}`)
}

/**
 * Decodes snapshot bytes (UTF-8 JSON) and checks their shape, including every module name and the
 * `lock.data` entries. Throws SNAPSHOT_INVALID with the JSON Pointer of the first problem on
 * `cause`. Blueprint documents are checked by `parseBlueprint` when loaded, not here.
 */
export function parseSnapshot(bytes: Uint8Array): IPartSnapshot {
  /** Parsed JSON value. */
  let parsed: unknown
  try {
    parsed = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
  } catch (error) {
    throw createPartContractError(
      PartContractErrorCode.snapshotInvalid,
      PartContractErrorText.snapshotInvalid('', SnapshotInvalidReason.json),
      error
    )
  }
  if (!isObject(parsed)) return invalid('', SnapshotInvalidReason.object)
  checkLock(parsed.lock)
  requireArray(parsed, 'blueprints', '')
  requireArray(parsed, 'descriptors', '')
  checkData((parsed.lock as Record<string, unknown>).data, parsed.descriptors)
  return parsed as unknown as IPartSnapshot
}
