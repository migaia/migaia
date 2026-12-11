/**
 * Machine-readable contract schemas (`@migaia/part-host`):
 *
 * - `buildUnitContractSchema`: JSON Schema of a unit's config plus its declared I/O (models, props,
 *   event payloads, resource operations).
 * - `generatePageJsonSchema`: Per-project JSON Schema (`part.pages.schema.json`) knowing every
 *   registered part id, prop spec, event name, store/derive/resource/context/model/effect address.
 */
import {
  resourceOpKind,
  streamTransportOf,
  type IModelFieldSpec,
  type IPropSpec,
  type IPropType
} from './define.ts'
import { resolveAddressOrThrow } from './find.ts'
import type { IGraph } from './graph-types.ts'
import { unitKey, type IProject } from './scan.ts'

/**
 * Prop value types an event payload may name directly (`eventPayloads: { change: 'string' }`); any
 * other string payload names a model. Keyed by `IPropType` so a new prop type cannot be missed.
 */
const PRIMITIVE_PAYLOAD_TYPES: ReadonlySet<string> = new Set(
  Object.keys({
    string: true,
    number: true,
    boolean: true,
    array: true,
    object: true,
    columns: true,
    resource: true,
    any: true
  } satisfies Record<IPropType, true>)
)

/** True when a string event payload names a prop value type rather than a model. */
function isPrimitivePayload(payload: string): payload is IPropType {
  return PRIMITIVE_PAYLOAD_TYPES.has(payload)
}

/** Converts one `IModelFieldSpec` into a JSON Schema property object. */
function modelFieldToJsonSchema(spec: IModelFieldSpec): Record<string, unknown> {
  if (spec.type === 'number') {
    return {
      type: 'number',
      ...(spec.min === undefined ? {} : { minimum: spec.min }),
      ...(spec.max === undefined ? {} : { maximum: spec.max })
    }
  }
  if (spec.type === 'boolean') return { type: 'boolean' }
  if (spec.type === 'array') return { type: 'array' }
  if (spec.type === 'object') return { type: 'object' }
  const opts = (spec as { readonly options?: readonly string[] }).options
  if (opts !== undefined && opts.length > 0) {
    return { type: 'string', enum: [...opts] }
  }
  return {
    type: 'string',
    ...(spec.min === undefined ? {} : { minLength: spec.min }),
    ...(spec.max === undefined ? {} : { maxLength: spec.max }),
    ...(spec.pattern === undefined ? {} : { pattern: spec.pattern })
  }
}

/** Converts a `defineModel` unit into a JSON Schema object, or `{}` if not found. */
function modelIdToJsonSchema(project: IProject, modelId: string): Record<string, unknown> {
  const unit = project.units.get(unitKey('model', modelId))
  if (unit?.config.kind !== 'model') return { $comment: `model:${modelId}` }
  const properties: Record<string, unknown> = {}
  const required: string[] = []
  for (const [name, fieldSpec] of Object.entries(unit.config.fields)) {
    properties[name] = modelFieldToJsonSchema(fieldSpec)
    if (fieldSpec.required === true) required.push(name)
  }
  return {
    type: 'object',
    title: modelId,
    properties,
    ...(required.length > 0 ? { required } : {})
  }
}

/** Converts one `IPropSpec` into a JSON Schema definition. */
export function propSpecToJsonSchema(project: IProject, spec: IPropSpec): Record<string, unknown> {
  if (typeof spec === 'string') {
    if (spec === 'string' || spec === 'number' || spec === 'boolean' || spec === 'array') {
      return { type: spec }
    }
    if (spec === 'columns') return { type: 'array', items: { type: 'object' } }
    if (spec === 'object' || spec === 'resource') return { type: 'object' }
    return {}
  }
  if (spec.type === 'enum') return { type: 'string', enum: [...spec.options] }
  if (spec.type === 'model') return modelIdToJsonSchema(project, spec.model)
  if (spec.type === 'arrayOf') {
    return { type: 'array', items: propSpecToJsonSchema(project, spec.item) }
  }
  if (spec.type === 'shape') {
    const properties: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(spec.fields)) {
      properties[k] = propSpecToJsonSchema(project, v)
    }
    return { type: 'object', properties }
  }
  if (spec.options !== undefined) return { type: 'string', enum: [...spec.options] }
  return propSpecToJsonSchema(project, spec.type)
}

/**
 * Returns the machine-readable JSON Schema contract of any addressable unit (config + declared
 * I/O). Throws coded `UNKNOWN_ADDRESS` with suggestions if `address` is missing.
 */
export function buildUnitContractSchema(
  project: IProject,
  graph: IGraph,
  rawAddress: string
): Record<string, unknown> {
  const resolved = resolveAddressOrThrow(project, graph, rawAddress)
  const baseKey = unitKey(resolved.parsed.kind, resolved.parsed.id)
  const unit = project.units.get(baseKey)
  if (unit === undefined) {
    return {
      address: resolved.canonical,
      kind: resolved.parsed.kind,
      loc: resolved.loc
    }
  }
  const c = unit.config
  if (c.kind === 'part') {
    const propSchemas: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(c.props)) {
      propSchemas[k] = propSpecToJsonSchema(project, v)
    }
    const eventSchemas: Record<string, unknown> = {}
    for (const ev of c.events) {
      const payload = c.eventPayloads?.[ev]
      eventSchemas[ev] =
        payload === undefined
          ? {}
          : typeof payload === 'string' && !isPrimitivePayload(payload)
            ? modelIdToJsonSchema(project, payload)
            : propSpecToJsonSchema(project, payload)
    }
    return {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      address: resolved.canonical,
      kind: 'part',
      loc: resolved.loc,
      config: c,
      io: {
        props: { type: 'object', properties: propSchemas },
        events: eventSchemas
      }
    }
  }
  if (c.kind === 'effect') {
    return {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      address: resolved.canonical,
      kind: 'effect',
      loc: resolved.loc,
      config: c,
      io: {
        input: c.input !== undefined ? modelIdToJsonSchema(project, c.input) : {},
        result: c.result !== undefined ? modelIdToJsonSchema(project, c.result) : {},
        reads: c.reads.map((s) => `store:${s}`),
        writes: c.writes.map((s) => `store:${s}`),
        resources: c.resources.map((r) => `resource:${r}`),
        raises: c.raises ?? []
      }
    }
  }
  if (c.kind === 'resource') {
    const ops: Record<string, unknown> = {}
    /** Declared reads for O(1) operation kind lookups. */
    const readOps = new Set(c.reads ?? [])
    for (const opName of Object.keys(c.operations)) {
      const ioSpec = c.io?.[opName]
      /** Stream settings when the operation is a stream. */
      const stream =
        c.streams !== undefined && Object.hasOwn(c.streams, opName) ? c.streams[opName] : undefined
      ops[opName] = {
        opKind: resourceOpKind(c, opName, readOps),
        ...(stream === undefined ? {} : { transport: streamTransportOf(stream) }),
        input: ioSpec?.input !== undefined ? modelIdToJsonSchema(project, ioSpec.input) : {},
        output: ioSpec?.output !== undefined ? modelIdToJsonSchema(project, ioSpec.output) : {},
        errors: ioSpec?.errors ?? []
      }
    }
    return {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      address: resolved.canonical,
      kind: 'resource',
      loc: resolved.loc,
      config: c,
      io: { operations: ops }
    }
  }
  if (c.kind === 'model') {
    return {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      address: resolved.canonical,
      kind: 'model',
      loc: resolved.loc,
      config: c,
      io: { schema: modelIdToJsonSchema(project, unit.id) }
    }
  }
  return {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    address: resolved.canonical,
    kind: unit.kind,
    loc: resolved.loc,
    config: c
  }
}

/** Schema of a page title: a literal, or a message reference with optional arguments. */
const PAGE_TITLE_SCHEMA = {
  anyOf: [
    { type: 'string' },
    {
      type: 'object',
      required: ['$t'],
      properties: { $t: { type: 'string' }, args: { type: 'object' } },
      additionalProperties: false
    }
  ]
} as const

/**
 * Generates a per-project JSON Schema (`part.pages.schema.json`) knowing every registered part id,
 * prop name, event name, store id, derive id, resource id, context id, model id, and effect id.
 */
export function generatePageJsonSchema(project: IProject): Record<string, unknown> {
  const partIds: string[] = []
  /** O(1) dedup for part id and unqualified local id entries. */
  const seenPartIds = new Set<string>()
  const storeIds: string[] = []
  const deriveIds: string[] = []
  const resourceIds: string[] = []
  const contextIds: string[] = []
  const modelIds: string[] = []
  const effectIds: string[] = []
  const layoutIds: string[] = []

  for (const unit of project.units.values()) {
    if (unit.kind === 'part') {
      for (const pid of [unit.id, unit.localId]) {
        if (!seenPartIds.has(pid)) {
          seenPartIds.add(pid)
          partIds.push(pid)
        }
      }
    } else if (unit.kind === 'store') storeIds.push(unit.id)
    else if (unit.kind === 'derive') deriveIds.push(unit.id)
    else if (unit.kind === 'resource') resourceIds.push(unit.id)
    else if (unit.kind === 'context') contextIds.push(unit.id)
    else if (unit.kind === 'model') modelIds.push(unit.id)
    else if (unit.kind === 'effect') effectIds.push(unit.id)
    else if (unit.kind === 'layout') layoutIds.push(unit.id)
  }

  return {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    $id: `partom://${project.info.org}/${project.info.project}/part.pages.schema.json`,
    title: `Tianshu Page Schema (${project.info.org}/${project.info.project})`,
    type: 'object',
    required: ['id', 'root'],
    properties: {
      $schema: { type: 'string' },
      id: { type: 'string', minLength: 1 },
      route: { type: 'string' },
      title: PAGE_TITLE_SCHEMA,
      ...(layoutIds.length > 0
        ? { layout: { type: 'string', enum: layoutIds } }
        : { layout: { type: 'string' } }),
      ...(effectIds.length > 0
        ? { onMount: { type: 'string', enum: effectIds } }
        : { onMount: { type: 'string' } }),
      root: { $ref: '#/$defs/PageNode' }
    },
    $defs: {
      Binding: {
        oneOf: [
          {
            type: 'object',
            required: ['store', 'select'],
            properties: {
              store: storeIds.length > 0 ? { type: 'string', enum: storeIds } : { type: 'string' },
              select: { type: 'string' },
              key: {}
            }
          },
          {
            type: 'object',
            required: ['derive'],
            properties: {
              derive:
                deriveIds.length > 0 ? { type: 'string', enum: deriveIds } : { type: 'string' },
              select: { type: 'string' },
              params: { type: 'object' }
            }
          },
          {
            type: 'object',
            required: ['resource'],
            properties: {
              resource: { type: 'string' },
              select: { type: 'string' }
            }
          },
          {
            type: 'object',
            required: ['context', 'field'],
            properties: {
              context:
                contextIds.length > 0 ? { type: 'string', enum: contextIds } : { type: 'string' },
              field: { type: 'string' }
            }
          },
          { type: 'object', required: ['$asset'], properties: { $asset: { type: 'string' } } },
          { type: 'object', required: ['$t'], properties: { $t: { type: 'string' } } },
          { type: 'object', required: ['$item'], properties: { $item: {} } },
          { type: 'object', required: ['$route'], properties: { $route: {} } },
          {
            type: 'object',
            required: ['$field'],
            properties: { $field: { type: 'string' }, select: { type: 'string' } }
          },
          { type: 'object', required: ['$form'], properties: { $form: { type: 'string' } } }
        ]
      },
      PageNode: {
        type: 'object',
        required: ['id'],
        properties: {
          id: { type: 'string', minLength: 1 },
          part:
            partIds.length > 0 ? { type: 'string', enum: ['', ...partIds] } : { type: 'string' },
          fragment: { type: 'string' },
          props: { type: 'object' },
          bind: { type: 'object', additionalProperties: { $ref: '#/$defs/Binding' } },
          on: { type: 'object' },
          partMajor: { type: 'integer', minimum: 1 },
          agent: {
            type: 'object',
            required: ['events'],
            properties: {
              events: { type: 'array', minItems: 1, items: { type: 'string' } },
              describe: {}
            }
          },
          form: {
            type: 'object',
            required: ['model'],
            properties: {
              model: modelIds.length > 0 ? { type: 'string', enum: modelIds } : { type: 'string' },
              engine: { type: 'string' }
            }
          },
          children: { type: 'array', items: { $ref: '#/$defs/PageNode' } }
        }
      }
    }
  }
}
