/** Online data definitions (fragments, models, motion presets) as values, and their runtime form. */
import { validateDescriptor } from '../descriptor.ts'
import { PartContractErrorCode } from '../error-code.ts'
import { PartContractErrorText } from '../error-text.ts'
import { createPartContractError } from '../errors.ts'
import { MOTION_PRESET_KIND, MOTION_PRESET_KIND_NAME } from '../extension-kinds.ts'
import { JsonStandardSchema } from '../json-standard-schema.ts'
import { HTTP_API_KIND, HTTP_API_KIND_SCHEMA } from '../request-layer.ts'
import { isScopedMaterialId } from '../platform-id.ts'
import { isRecord } from '../record.ts'
import type { IStandardSchemaInput } from '../schema.ts'
import type { IDescriptor, IJsonSchema } from '../types.ts'
import { DataDefinitionKind, isContentHash, type IPartSnapshot } from './lock.ts'

/** One online data definition with its full descriptor; `revision` is the revision content hash. */
export type IRemoteDataDefinition = {
  readonly kind: DataDefinitionKind
  readonly id: string
  readonly revision: string
  readonly descriptor: IDescriptor
}

/**
 * Runtime form of a data definition, structurally compatible with the host's fragment, model and
 * extension definitions: fragments carry `argsSchema` when they have `args`, models `schema`.
 */
export type IRuntimeDataDefinition = {
  readonly descriptor: IDescriptor
  readonly schema?: IStandardSchemaInput
  readonly argsSchema?: IStandardSchemaInput
}

/** Reasons on `cause.reason` when `toRuntimeDataDefinition` rejects a definition. */
export const DataDefinitionInvalidReason = {
  kind: 'kind',
  id: 'id',
  revision: 'revision',
  scope: 'scope',
  externalRef: 'externalRef',
  descriptor: 'descriptor'
} as const

/** One rejection reason. */
export type DataDefinitionInvalidReason = keyof typeof DataDefinitionInvalidReason

/** Kind table that lets `validateDescriptor` accept motion presets. */
const DATA_KINDS: ReadonlyMap<string, typeof MOTION_PRESET_KIND> = new Map([
  [MOTION_PRESET_KIND_NAME, MOTION_PRESET_KIND],
  [HTTP_API_KIND, HTTP_API_KIND_SCHEMA]
])

/** JSON Pointer token escaping (RFC 6901). */
function token(key: string | number): string {
  return String(key).replace(/~/g, '~0').replace(/\//g, '~1')
}

/** Walk state of `findExternalRefs`: pointers found and the explicit work stack. */
type IRefWalk = {
  readonly found: string[]
  readonly stack: { readonly value: unknown; readonly pointer: string }[]
}

/** Visits one value: records an external `$ref` and pushes children on the stack. */
function visitRefValue(walk: IRefWalk, value: unknown, pointer: string): void {
  if (Array.isArray(value)) {
    for (let index = value.length - 1; index >= 0; index -= 1)
      walk.stack.push({ value: value[index], pointer: `${pointer}/${index}` })
    return
  }
  if (!isRecord(value)) return
  if (typeof value.$ref === 'string' && !value.$ref.startsWith('#/'))
    walk.found.push(`${pointer}/$ref`)
  /** Entries in reverse so the stack pops them in key order. */
  const entries = Object.entries(value)
  for (let index = entries.length - 1; index >= 0; index -= 1) {
    /** Key and child of the entry. */
    const [key, child] = entries[index] as [string, unknown]
    if (key !== '$ref') walk.stack.push({ value: child, pointer: `${pointer}/${token(key)}` })
  }
}

/**
 * JSON Pointers of every `$ref` that does not start with `#/`, in document order. One iterative
 * pass over a parsed document; never throws.
 */
export function findExternalRefs(document: unknown): readonly string[] {
  /** Walk state. */
  const walk: IRefWalk = { found: [], stack: [{ value: document, pointer: '' }] }
  while (walk.stack.length > 0) {
    /** Next value. */
    const next = walk.stack.pop() as { readonly value: unknown; readonly pointer: string }
    visitRefValue(walk, next.value, next.pointer)
  }
  return walk.found
}

/** Throws `DESCRIPTOR_INVALID` with `{ id, reason }` on `cause`, chaining a nested error. */
function dataInvalid(id: string, reason: DataDefinitionInvalidReason, cause?: unknown): never {
  /** Error object placed on `cause`. */
  const detail = cause === undefined ? { id, reason } : { id, reason, cause }
  throw createPartContractError(
    PartContractErrorCode.descriptorInvalid,
    PartContractErrorText.dataDefinitionInvalid(id, reason),
    detail
  )
}

/** Checks the identity fields of a data definition. */
function checkIdentity(data: IRemoteDataDefinition): void {
  if (!Object.hasOwn(DataDefinitionKind, data.kind) || data.kind !== data.descriptor.kind)
    dataInvalid(data.id, 'kind')
  if (data.id !== data.descriptor.id) dataInvalid(data.id, 'id')
  if (!isContentHash(data.revision)) dataInvalid(data.id, 'revision')
  if (!isScopedMaterialId(data.id)) dataInvalid(data.id, 'scope')
}

/** Validates the descriptor, keeping `validateDescriptor`'s error on the cause chain. */
function checkDescriptor(data: IRemoteDataDefinition): void {
  try {
    validateDescriptor(data.descriptor, { kinds: DATA_KINDS })
  } catch (cause) {
    dataInvalid(data.id, 'descriptor', cause)
  }
}

/**
 * Runtime definition of a data definition after checking it: kind, id, revision hash, scope prefix,
 * descriptor validity and no external `$ref` in the model schema or fragment args. Throws
 * `DESCRIPTOR_INVALID` with `cause.reason`; no network access; linear in the descriptor size.
 */
export function toRuntimeDataDefinition(data: IRemoteDataDefinition): IRuntimeDataDefinition {
  checkIdentity(data)
  checkDescriptor(data)
  /** Descriptor of the definition. */
  const descriptor = data.descriptor
  /** Schema carrying references: the model schema or the fragment args. */
  const schema: unknown =
    data.kind === 'model'
      ? descriptor.model?.schema
      : data.kind === 'http-api'
        ? (descriptor as unknown as { readonly operations?: unknown }).operations
        : descriptor.args
  if (schema !== undefined && findExternalRefs(schema).length > 0)
    dataInvalid(data.id, 'externalRef')
  if (data.kind === 'model')
    return { descriptor, schema: new JsonStandardSchema(schema as IJsonSchema) }
  if (data.kind === 'fragment' && descriptor.args !== undefined)
    return { descriptor, argsSchema: new JsonStandardSchema(descriptor.args) }
  return { descriptor }
}

/**
 * Data definitions of a parsed snapshot in `lock.data` order, each joined with the descriptor of
 * the same id from `snapshot.descriptors` (indexed once).
 */
export function remoteDataDefinitionsOf(snapshot: IPartSnapshot): readonly IRemoteDataDefinition[] {
  /** Descriptors by id. */
  const byId = new Map(snapshot.descriptors.map((descriptor) => [descriptor.id, descriptor]))
  return (snapshot.lock.data ?? []).map((entry) => ({
    kind: entry.kind,
    id: entry.id,
    revision: entry.revision,
    descriptor: byId.get(entry.id) as IDescriptor
  }))
}
