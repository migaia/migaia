/**
 * Machine-readable contract schemas (`@migaia/part-host`):
 *
 * - `buildUnitContractSchema`: JSON Schema of a unit's config plus its declared I/O (models, props,
 *   event payloads, resource operations).
 * - `generatePageJsonSchema`: Per-project JSON Schema (`part.pages.schema.json`) knowing every
 *   registered part id, prop spec, event name, store/derive/resource/context/model/effect address.
 */
import { ruleAt } from './rules-units.ts'
import {
  resourceOpKind,
  streamTransportOf,
  type ILayoutConfig,
  type IModelFieldSpec,
  type IPropSpec,
  type IPropType,
  type IResourceConfig
} from './define.ts'
import type { IParsedAddress } from './address.ts'
import { resolveAddressOrThrow } from './find.ts'
import type { IGraph } from './graph-types.ts'
import { extractUnitMessageCatalogs } from './messages.ts'
import { fragmentTreePage, layoutTreePage } from './node-layout.ts'
import type { IFragmentDefinition, IFragmentUnit } from './scan-types.ts'
import { unitKey, type IPage, type IPageNode, type IProject, type IUnit } from './scan.ts'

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

/** Own metadata of a tree node: everything but the subtrees, which are named by id. */
function nodeConfig(node: IPageNode): Record<string, unknown> {
  const { children, slots, ...config } = node
  return {
    ...config,
    ...(slots === undefined ? {} : { slots: Object.keys(slots) }),
    ...(children === undefined ? {} : { children: children.map((child) => child.id) })
  }
}

/** Node `nodeId` in the tree under `node`, through children and slot contents, in O(nodes). */
function findTreeNode(node: IPageNode, nodeId: string): IPageNode | undefined {
  if (node.id === nodeId) return node
  for (const child of node.children ?? []) {
    const found = findTreeNode(child, nodeId)
    if (found !== undefined) return found
  }
  for (const filled of Object.values(node.slots ?? {})) {
    const found = 'id' in filled ? findTreeNode(filled, nodeId) : undefined
    if (found !== undefined) return found
  }
  return undefined
}

/** Tree `pageId` of a page, of `fragment:<id>` or of `layout:<id>`. */
function treePage(project: IProject, pageId: string): IPage | undefined {
  if (pageId.startsWith('fragment:')) {
    const fragment = project.fragments.get(pageId.slice('fragment:'.length))
    return fragment && fragmentTreePage(fragment)
  }
  const layout = project.units.get(pageId)
  return layout === undefined
    ? project.pages.find((page) => page.id === pageId)
    : layoutTreePage(layout)
}

/** Contract of a page, fragment, slot or tree node; undefined for every other kind. */
function structureContract(
  project: IProject,
  graph: IGraph,
  address: IParsedAddress
): Record<string, unknown> | undefined {
  if (address.kind === 'page') {
    const {
      root,
      path: _path,
      repoPath: _repo,
      pointerLocs: _locs,
      ...config
    } = project.pages.find((page) => page.id === address.id) as IPage
    return { config: { ...config, root: `node:${address.id}/${root.id}` } }
  }
  if (address.kind === 'fragment') {
    const fragment = project.fragments.get(address.id) as IFragmentUnit
    const { root, ...config } = fragment.definition
    return { config: { ...config, root: `node:fragment:${address.id}/${root?.id}` } }
  }
  if (address.kind === 'slot') return slotContract(project, address)
  if (address.kind !== 'node') return undefined
  const page = treePage(project, address.pageId ?? '')
  const node = page && findTreeNode(page.root, address.nodeId ?? '')
  if (node === undefined) return undefined
  const type = node.fragment === undefined ? `part:${node.part}` : `fragment:${node.fragment}`
  /** Contract of what the node renders; a local part id is found under its full id. */
  const key = graph.edges.find(
    (edge) =>
      edge.from === `node:${address.id}` &&
      (edge.type === 'instance-of' || edge.type === 'uses-fragment')
  )?.to
  const io = key === undefined ? undefined : contractIo(project, graph, key)
  return { config: nodeConfig(node), type: key ?? type, ...(io === undefined ? {} : { io }) }
}

/** Declared I/O of unit `key`: typed props and events of a part, props and slots of a fragment. */
function contractIo(project: IProject, graph: IGraph, key: string): unknown {
  const contract = buildUnitContractSchema(project, graph, key)
  if (contract.kind !== 'fragment') return contract.io
  const { props, slots } = contract.config as IFragmentDefinition
  return { props, slots }
}

/** Owner and declaration of a fragment or layout slot. */
function slotContract(project: IProject, address: IParsedAddress): Record<string, unknown> {
  const name = address.fragment ?? ''
  if (address.id.startsWith('layout:')) {
    const layout = project.units.get(address.id)?.config as ILayoutConfig
    const slots = layout.slots
    return {
      owner: address.id,
      config:
        slots === undefined || Array.isArray(slots) ? {} : (slots as Record<string, unknown>)[name]
    }
  }
  return {
    owner: `fragment:${address.id}`,
    config: project.fragments.get(address.id)?.definition.slots?.[name]
  }
}

/** Contract of one entry of a unit: a resource operation or a message key. */
function unitEntryContract(
  project: IProject,
  unit: IUnit,
  entry: string | undefined
): Record<string, unknown> | undefined {
  if (entry === undefined) return undefined
  const c = unit.config
  if (c.kind === 'resource' && Object.hasOwn(c.operations, entry))
    return { io: resourceOpSchema(project, c, entry, new Set(c.reads ?? [])) }
  if (c.kind === 'rules') return { config: ruleAt(c, entry) }
  if (c.kind !== 'messages') return undefined
  const texts: Record<string, string> = {}
  for (const [locale, table] of Object.entries(extractUnitMessageCatalogs(unit) ?? {}))
    if (Object.hasOwn(table, entry)) texts[locale] = table[entry]
  return { config: texts }
}

/** Kind, payload schemas and errors of operation `op`. */
function resourceOpSchema(
  project: IProject,
  c: IResourceConfig,
  op: string,
  readOps: ReadonlySet<string>
): Record<string, unknown> {
  const ioSpec = c.io?.[op]
  /** Stream settings when the operation is a stream. */
  const stream = c.streams !== undefined && Object.hasOwn(c.streams, op) ? c.streams[op] : undefined
  return {
    opKind: resourceOpKind(c, op, readOps),
    ...(stream === undefined ? {} : { transport: streamTransportOf(stream) }),
    input: ioSpec?.input !== undefined ? modelIdToJsonSchema(project, ioSpec.input) : {},
    output: ioSpec?.output !== undefined ? modelIdToJsonSchema(project, ioSpec.output) : {},
    errors: ioSpec?.errors ?? []
  }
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
  /** What every contract starts with. */
  const head = { address: resolved.canonical, kind: resolved.parsed.kind, loc: resolved.loc }
  const structure = structureContract(project, graph, resolved.parsed)
  if (structure !== undefined) return { ...head, ...structure }
  const unit = project.units.get(unitKey(resolved.parsed.kind, resolved.parsed.id))
  if (unit === undefined) return head
  const c = unit.config
  const entry = unitEntryContract(project, unit, resolved.parsed.fragment)
  if (entry !== undefined) return { ...head, ...entry }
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
    for (const opName of Object.keys(c.operations))
      ops[opName] = resourceOpSchema(project, c, opName, readOps)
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
