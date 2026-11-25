/**
 * Generation of resource and effect descriptors from command catalog entries. Depends only on the
 * entry shape, so build-time generators can run it without loading the commands subentry.
 */
import { isRecord } from '../record.ts'
import type { IDescriptor, IJsonSchema } from '../types.ts'

/** Catalog entry fields the generator reads; `commandCatalog()` entries satisfy this shape. */
export type ICommandEntryShape = {
  readonly name: string
  readonly title: string
  readonly description: string
  readonly kind: 'read' | 'write'
  readonly level: string
  readonly idempotency: 'key' | 'none'
  readonly input: IJsonSchema
  readonly output: IJsonSchema
  readonly invalidates?: readonly string[]
}

/**
 * Generator options: `transport` is the Feature name of the generic command transport, written to
 * every descriptor's meta; `include` filters entries.
 */
export type ICommandDescriptorOptions = {
  readonly transport: string
  readonly include?: (entry: ICommandEntryShape) => boolean
}

/**
 * `meta['part.command']` of a generated descriptor. `version` is present when the input carries
 * `expectedVersion`, `paging` when it carries the page input; `scope` lists fields the route fills
 * (`project` on project-level commands); `tags` are the invalidation tags of a resource (`[name]`,
 * empty on effects); `invalidates` is always present on write effects; `secret` lists dot paths of
 * `x-secret` output fields.
 */
export type ICommandDescriptorMeta = {
  readonly name: string
  readonly kind: 'read' | 'write'
  readonly transport: string
  readonly idempotency: 'key' | 'none'
  readonly version?: { readonly field: 'expectedVersion' }
  readonly paging?: { readonly cursor: 'cursor'; readonly next: 'next' }
  readonly scope: readonly string[]
  readonly tags: readonly string[]
  readonly invalidates?: readonly string[]
  readonly secret?: readonly string[]
}

/** Meta key of generated descriptors. */
export const COMMAND_META_KEY = 'part.command'

/** Input fields the runtime fills for write effects; fixed size two. */
const RUNTIME_FIELDS: readonly string[] = ['idempotencyKey', 'expectedVersion']

/** Descriptor id of a command: `cmd.<name>@1`. */
export function commandDescriptorId(name: string): string {
  return `cmd.${name}@1`
}

/** Top-level property names of an object schema, including every `oneOf` branch. */
function propertyNames(schema: IJsonSchema): ReadonlySet<string> {
  /** Names collected. */
  const names = new Set<string>()
  for (const branch of [schema, ...(Array.isArray(schema.oneOf) ? schema.oneOf : [])])
    if (isRecord(branch) && isRecord(branch.properties))
      for (const name of Object.keys(branch.properties)) names.add(name)
  return names
}

/** Copy of an object schema (and its `oneOf` branches) without the given top-level fields. */
function withoutFields(schema: IJsonSchema, fields: ReadonlySet<string>): IJsonSchema {
  /** Copy of the schema. */
  const copy: Record<string, unknown> = { ...schema }
  if (isRecord(schema.properties)) {
    /** Kept properties. */
    const properties: Record<string, unknown> = {}
    for (const [name, child] of Object.entries(schema.properties))
      if (!fields.has(name)) properties[name] = child
    copy.properties = properties
  }
  if (Array.isArray(schema.required))
    copy.required = schema.required.filter((name) => !fields.has(String(name)))
  if (Array.isArray(schema.oneOf))
    copy.oneOf = schema.oneOf.map((branch) =>
      isRecord(branch) ? withoutFields(branch, fields) : branch
    )
  return copy
}

/** Dot paths of `x-secret: true` properties, walked through nested object properties. */
function secretPaths(schema: unknown, base: string, out: string[]): void {
  if (!isRecord(schema)) return
  if (schema['x-secret'] === true && base !== '') out.push(base)
  if (isRecord(schema.properties))
    for (const [name, child] of Object.entries(schema.properties))
      secretPaths(child, base === '' ? name : `${base}.${name}`, out)
}

/** Meta of one entry. */
function metaOf(
  entry: ICommandEntryShape,
  transport: string,
  names: ReadonlySet<string>
): ICommandDescriptorMeta {
  /** Secret output paths. */
  const secret: string[] = []
  secretPaths(entry.output, '', secret)
  return {
    name: entry.name,
    kind: entry.kind,
    transport,
    idempotency: entry.idempotency,
    ...(names.has('expectedVersion') ? { version: { field: 'expectedVersion' as const } } : {}),
    ...(names.has('cursor') && names.has('limit')
      ? { paging: { cursor: 'cursor' as const, next: 'next' as const } }
      : {}),
    scope: entry.level === 'project' ? ['project'] : [],
    tags: entry.kind === 'read' ? [entry.name] : [],
    ...(entry.kind === 'write' ? { invalidates: entry.invalidates ?? [] } : {}),
    ...(secret.length > 0 ? { secret } : {})
  }
}

/** Descriptor of one entry. */
function descriptorOf(entry: ICommandEntryShape, meta: ICommandDescriptorMeta): IDescriptor {
  /** Fields left out of the args schema. */
  const dropped = new Set<string>(
    entry.kind === 'read' ? ['cursor', ...meta.scope] : [...RUNTIME_FIELDS, ...meta.scope]
  )
  /** Shared descriptor fields. */
  const base = {
    id: commandDescriptorId(entry.name),
    title: entry.title,
    description: entry.description,
    args: withoutFields(entry.input, dropped),
    meta: { [COMMAND_META_KEY]: meta }
  }
  return entry.kind === 'read'
    ? { kind: 'resource', ...base, editor: { result: entry.output } }
    : { kind: 'effect', ...base }
}

/**
 * Resource descriptors for read commands and effect descriptors for write commands, in catalog
 * order. Entries whose input schema is not an object schema are skipped and named in `skipped`. One
 * pass, linear in the catalog size; never throws and does not modify the catalog.
 */
export function commandDescriptors(
  catalog: readonly ICommandEntryShape[],
  options: ICommandDescriptorOptions
): {
  readonly resources: readonly IDescriptor[]
  readonly effects: readonly IDescriptor[]
  readonly skipped: readonly string[]
} {
  /** Output lists. */
  const resources: IDescriptor[] = []
  const effects: IDescriptor[] = []
  const skipped: string[] = []
  for (const entry of catalog) {
    if (options.include !== undefined && !options.include(entry)) continue
    if (!isRecord(entry.input) || entry.input.type !== 'object') {
      skipped.push(entry.name)
      continue
    }
    /** Descriptor of the entry. */
    const descriptor = descriptorOf(
      entry,
      metaOf(entry, options.transport, propertyNames(entry.input))
    )
    if (entry.kind === 'read') resources.push(descriptor)
    else effects.push(descriptor)
  }
  return { resources, effects, skipped }
}
