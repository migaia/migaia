/**
 * The typed source tree a page node can bind to, shared by `partom graph sources` and the editor's
 * binding picker. Groups come in a fixed order (stores, derives, resources, contexts, route params,
 * template items, form fields, form state, messages, assets); a group appears only when it has
 * entries in the node's scope. Every bindable entry carries the exact binding object it writes and
 * its canonical label (`store:orders.loading`). Runtime-neutral: it reads unit configs and the type
 * shapes the scanner already found, never files.
 */
import type { IPropSpec } from './define.ts'
import type { IBinding, IPageNode } from './scan-types.ts'
import {
  arrayItemShape,
  propBaseType,
  shapeAtPath,
  shapeFillsProp,
  typeLabel,
  UNKNOWN_SHAPE,
  type ITypeShape
} from './type-shape.ts'

/**
 * Source group kinds in display order:
 *
 * - `store`, `derive`, `resource`, `context`: project units;
 * - `route`: params of the page route;
 * - `item`: fields of the nearest enclosing template's item;
 * - `field`, `form`: fields and state of the nearest enclosing form;
 * - `t`: message keys;
 * - `asset`: uploaded assets.
 */
export const BindingSourceKind = {
  store: 'store',
  derive: 'derive',
  resource: 'resource',
  context: 'context',
  route: 'route',
  item: 'item',
  field: 'field',
  form: 'form',
  t: 't',
  asset: 'asset'
} as const

export type BindingSourceKind = keyof typeof BindingSourceKind

/** Group title in each UI locale. */
export type IBindingSourceTitle = { readonly zh: string; readonly en: string }

/** Localized group titles shown by the picker and printed by the CLI. */
export const BINDING_SOURCE_TITLES: Readonly<Record<BindingSourceKind, IBindingSourceTitle>> = {
  store: { zh: '状态仓库', en: 'Stores' },
  derive: { zh: '派生数据', en: 'Derives' },
  resource: { zh: '资源接口', en: 'Resources' },
  context: { zh: '上下文', en: 'Contexts' },
  route: { zh: '路由参数', en: 'Route params' },
  item: { zh: '当前列表项', en: 'List item' },
  field: { zh: '表单字段', en: 'Form fields' },
  form: { zh: '表单状态', en: 'Form state' },
  t: { zh: '文案', en: 'Messages' },
  asset: { zh: '素材', en: 'Assets' }
}

/** One source: a bindable value (`binding` set) or a heading for its children (`binding` null). */
export type IBindingSourceEntry = {
  readonly binding: IBinding | null
  /** Canonical text of the source, unique within the tree. */
  readonly label: string
  /** Type label (`string`, `IOrder[]`, ...). */
  readonly type: string
  readonly children?: readonly IBindingSourceEntry[]
  /**
   * Whether the value can fill the prop named in `IBindingSourceInput.accepts`; set only on
   * bindable entries and only when `accepts` is given.
   */
  readonly fits?: boolean
}

/** Entry while the tree is built: the shape stays until `finishEntry` turns it into a label. */
type IDraftEntry = {
  readonly binding: IBinding | null
  readonly label: string
  readonly shape: ITypeShape
  readonly children?: readonly IDraftEntry[]
}

/** One group of sources of one kind. */
export type IBindingSourceGroup = {
  readonly kind: BindingSourceKind
  readonly title: IBindingSourceTitle
  readonly entries: readonly IBindingSourceEntry[]
}

/** A unit as the source tree reads it. */
export type IBindingSourceUnit = {
  readonly kind: string
  readonly id: string
  readonly config?: unknown
}

/** What the source tree is built from. */
export type IBindingSourceInput = {
  readonly units: readonly IBindingSourceUnit[]
  /** Type shapes of store, derive, resource and model units, keyed `<kind>:<id>`. */
  readonly unitTypes: Readonly<Record<string, ITypeShape>>
  readonly page: { readonly route?: string; readonly root: IPageNode }
  readonly nodeId: string
  readonly assets?: readonly { readonly hash: string }[]
  /** Declared type of the prop the picker writes; bindable entries then carry `fits`. */
  readonly accepts?: IPropSpec
}

/** Shape of every message, route param and asset value. */
const STRING_SHAPE: ITypeShape = { kind: 'string' }

/** Form-state keys of `$form` with their shapes. */
const FORM_STATE: Readonly<Record<string, ITypeShape>> = {
  canSubmit: { kind: 'boolean' },
  submitBlocked: { kind: 'boolean' },
  errorCount: { kind: 'number' },
  announcement: { kind: 'string' },
  statusText: { kind: 'string' }
}

/** Per-field handle keys of `$field` with their shapes. */
const FIELD_HANDLES: Readonly<Record<string, ITypeShape>> = {
  error: { kind: 'string' },
  errorId: { kind: 'string' },
  controlId: { kind: 'string' },
  ariaInvalid: { kind: 'boolean' }
}

/** Message namespace whose keys bind without a namespace prefix. */
const DEFAULT_MESSAGES = 'common'

/** Route param pattern (`/orders/:id`). */
const ROUTE_PARAM = /:([A-Za-z_][\w]*)/g

/** What encloses the node: contexts, the nearest template source and the nearest form model. */
type INodeScope = {
  readonly contexts: readonly string[]
  readonly itemSource?: IBinding
  readonly formModel?: string
}

/** Makes the binding of the value at field path `path` below a source. */
type IBindingAt = (path: string) => IBinding | null

/** One level of the depth-first walk that locates the node. */
type IWalkFrame = {
  readonly node: IPageNode
  readonly contexts: readonly string[]
  readonly itemSource?: IBinding
  readonly formModel?: string
}

/** Rows source of a node: a template's rows, or a table's bound rows or source. */
function rowsSource(node: IPageNode): IBinding | undefined {
  return node.template?.rows ?? node.bind?.rows ?? node.bind?.source
}

/** Scope inside `frame.node` for its descendants (template items, column cells, contexts, forms). */
function innerFrame(frame: IWalkFrame, child: IPageNode, viaColumn: boolean): IWalkFrame {
  /** Node owning the scope. */
  const node = frame.node
  return {
    node: child,
    contexts: child.context === undefined ? frame.contexts : [...frame.contexts, child.context],
    itemSource:
      (node.template !== undefined || viaColumn ? rowsSource(node) : undefined) ?? frame.itemSource,
    formModel: child.form?.model ?? frame.formModel
  }
}

/** Column template roots of a table node. */
function columnTemplates(node: IPageNode): readonly IPageNode[] {
  /** Declared columns. */
  const columns = node.props?.columns
  if (!Array.isArray(columns)) return []
  return columns.flatMap((column: { template?: IPageNode }) =>
    column?.template === undefined ? [] : [column.template]
  )
}

/** Scope of node `nodeId` below `root`, or undefined when no node has that id. O(nodes). */
export function nodeScope(root: IPageNode, nodeId: string): INodeScope | undefined {
  /** Frames still to visit. */
  const stack: IWalkFrame[] = [
    {
      node: root,
      contexts: root.context === undefined ? [] : [root.context],
      formModel: root.form?.model
    }
  ]
  while (stack.length > 0) {
    /** Frame being visited. */
    const frame = stack.pop() as IWalkFrame
    if (frame.node.id === nodeId) return frame
    for (const next of frame.node.children ?? []) stack.push(innerFrame(frame, next, false))
    for (const slotted of Object.values(frame.node.slots ?? {}))
      if ('id' in slotted) stack.push(innerFrame(frame, slotted as IPageNode, false))
    for (const cell of columnTemplates(frame.node)) stack.push(innerFrame(frame, cell, true))
  }
  return undefined
}

/**
 * Snapshot field of a resource binding that holds the operation result. A resource binding reads
 * the request snapshot at run time (`status`, `data`, `error`, `progress`), so its result is read
 * as `select: 'data…'`; the other fields describe the request, not the result.
 */
const RESOURCE_DATA = 'data'

/** Request status of a resource snapshot, as its literal union. */
const SNAPSHOT_STATUS_SHAPE: ITypeShape = { kind: 'union', text: "'loading' | 'ready' | 'error'" }

/** Connection state of a stream snapshot, as its literal union. */
const CONNECTION_STATE_SHAPE: ITypeShape = {
  kind: 'union',
  text: "'connecting' | 'open' | 'reconnecting' | 'closed'"
}

/**
 * Snapshot of a stream operation as bindings read it: request status, connection state and the
 * folded `data`. Stream bindings select into it directly (`status`, `connection.state`, `data…`).
 */
function streamSnapshotShape(data: ITypeShape): ITypeShape {
  return {
    kind: 'object',
    fields: {
      status: SNAPSHOT_STATUS_SHAPE,
      connection: { kind: 'object', fields: { state: CONNECTION_STATE_SHAPE } },
      [RESOURCE_DATA]: data
    }
  }
}

/** Shapes of the snapshot fields that describe the request rather than the result, by path. */
const REQUEST_FIELD_SHAPES: Readonly<Record<string, ITypeShape>> = {
  status: SNAPSHOT_STATUS_SHAPE,
  'connection.state': CONNECTION_STATE_SHAPE
}

/** Prop type that takes a whole resource snapshot (a table's `source`). */
const RESOURCE_PROP = 'resource'

/** Resource id, operation and snapshot path of a resource binding (`res.op` tail, then select). */
function splitResource(binding: { readonly resource: string; readonly select?: string }) {
  /** `res.op[.path]` segments. */
  const [res = '', op = '', ...rest] = binding.resource.split('.')
  /** Path below the snapshot. */
  const path = [...rest, ...(binding.select ? [binding.select] : [])].join('.')
  return { res, op, path }
}

/**
 * Path below the operation result of snapshot path `path`: empty for the snapshot or its `data`,
 * the rest after `data.`, undefined for a request field such as `status`.
 */
function resultPath(path: string): string | undefined {
  if (path === '' || path === RESOURCE_DATA) return ''
  return path.startsWith(`${RESOURCE_DATA}.`) ? path.slice(RESOURCE_DATA.length + 1) : undefined
}

/** Shape of the unit `<kind>:<id>`, or `unknown`. */
function unitShape(input: Pick<IBindingSourceInput, 'unitTypes'>, kind: string, id: string) {
  return input.unitTypes[`${kind}:${id}`] ?? UNKNOWN_SHAPE
}

/** Shape of the value `binding` reads, or `unknown` when the scanner could not type it. */
export function bindingShape(
  input: Pick<IBindingSourceInput, 'unitTypes'>,
  binding: IBinding
): ITypeShape {
  if ('store' in binding)
    return shapeAtPath(unitShape(input, 'store', binding.store), binding.select)
  if ('derive' in binding)
    return shapeAtPath(unitShape(input, 'derive', binding.derive), binding.select ?? '')
  if ('resource' in binding) {
    const { res, op, path } = splitResource(binding)
    /** Path below the operation result; undefined for a request field. */
    const below = resultPath(path)
    if (below === undefined)
      return Object.hasOwn(REQUEST_FIELD_SHAPES, path)
        ? (REQUEST_FIELD_SHAPES[path] as ITypeShape)
        : UNKNOWN_SHAPE
    return shapeAtPath(shapeAtPath(unitShape(input, 'resource', res), op), below)
  }
  return UNKNOWN_SHAPE
}

/** Binding maker of headings: nothing below them binds directly. */
const NO_BINDING: IBindingAt = () => null

/**
 * Entries for the fields of `shape` below `label`: object fields recurse with their bindings; the
 * item fields of an array of objects follow under `[]` and are headings only.
 */
function fieldEntries(
  label: string,
  shape: ITypeShape,
  bindingAt: IBindingAt,
  path: string
): readonly IDraftEntry[] | undefined {
  if (shape.kind === 'object') {
    return Object.entries(shape.fields).map(([field, fieldShape]) => {
      /** Field path from the source root. */
      const fieldPath = path === '' ? field : `${path}.${field}`
      return sourceEntry(
        `${label}.${field}`,
        fieldShape,
        bindingAt(fieldPath),
        bindingAt,
        fieldPath
      )
    })
  }
  /** Item of an array source. */
  const item = arrayItemShape(shape)
  if (item?.kind !== 'object') return undefined
  return Object.entries(item.fields).map(([field, fieldShape]) =>
    sourceEntry(`${label}[].${field}`, fieldShape, null, NO_BINDING, '')
  )
}

/** One entry with its typed children. */
function sourceEntry(
  label: string,
  shape: ITypeShape,
  binding: IBinding | null,
  bindingAt: IBindingAt,
  path: string
): IDraftEntry {
  /** Child entries. */
  const children = fieldEntries(label, shape, bindingAt, path)
  return { binding, label, shape, ...(children === undefined ? {} : { children }) }
}

/** Store entries: one heading per store, its fields below. */
function storeEntries(input: IBindingSourceInput): IDraftEntry[] {
  /** Entries in unit order. */
  const out: IDraftEntry[] = []
  for (const unit of input.units) {
    if (unit.kind !== 'store') continue
    /** Store id the field bindings read. */
    const store = unit.id
    out.push(
      sourceEntry(
        `store:${store}`,
        unitShape(input, 'store', store),
        null,
        (select) => ({ store, select }),
        ''
      )
    )
  }
  return out
}

/** Derive entries: the whole value of each derive, its fields below. */
function deriveEntries(input: IBindingSourceInput): IDraftEntry[] {
  /** Entries in unit order. */
  const out: IDraftEntry[] = []
  for (const unit of input.units) {
    if (unit.kind !== 'derive') continue
    /** Derive id the bindings read. */
    const derive = unit.id
    out.push(
      sourceEntry(
        `derive:${derive}`,
        unitShape(input, 'derive', derive),
        { derive },
        (select) => ({ derive, select }),
        ''
      )
    )
  }
  return out
}

/**
 * Resource entries: one heading per resource, each operation's result below. An operation and its
 * fields write the snapshot's `data` path for a prop that takes a value; the listing and a prop
 * that takes a resource keep the bare operation, which reads the snapshot (a list template iterates
 * its data).
 */
function resourceEntries(input: IBindingSourceInput): IDraftEntry[] {
  /** True when no value prop is being bound: the listing, or a prop that takes the snapshot. */
  const bare = input.accepts === undefined || propBaseType(input.accepts) === RESOURCE_PROP
  /** Entries in unit order. */
  const out: IDraftEntry[] = []
  for (const unit of input.units) {
    if (unit.kind !== 'resource') continue
    /** Shape with one field per operation. */
    const shape = unitShape(input, 'resource', unit.id)
    /** Resource config as far as entries read it. */
    const config = (unit.config ?? {}) as {
      operations?: Record<string, unknown>
      streams?: Record<string, unknown>
    }
    /** Declared operation names. */
    const ops = Object.keys(config.operations ?? {})
    /** Stream settings by operation. */
    const streams = config.streams ?? {}
    /** One entry per operation. */
    const children: IDraftEntry[] = []
    for (const op of ops) {
      /** `res.op` reference the bindings read. */
      const resource = `${unit.id}.${op}`
      if (Object.hasOwn(streams, op)) {
        children.push(
          sourceEntry(
            `resource:${resource}`,
            streamSnapshotShape(shapeAtPath(shape, op)),
            bare ? { resource } : { resource, select: RESOURCE_DATA },
            (select) => ({ resource, select }),
            ''
          )
        )
        continue
      }
      children.push(
        sourceEntry(
          `resource:${resource}`,
          shapeAtPath(shape, op),
          bare ? { resource } : { resource, select: RESOURCE_DATA },
          (select) => ({ resource, select: `${RESOURCE_DATA}.${select}` }),
          ''
        )
      )
    }
    out.push({ binding: null, label: `resource:${unit.id}`, shape, children })
  }
  return out
}

/** Context entries for the contexts enclosing the node, typed by the store paths they map. */
function contextEntries(input: IBindingSourceInput, scope: INodeScope): IDraftEntry[] {
  /** Contexts in scope. */
  const inScope = new Set(scope.contexts)
  /** Entries in unit order. */
  const out: IDraftEntry[] = []
  for (const unit of input.units) {
    if (unit.kind !== 'context' || !inScope.has(unit.id)) continue
    /** Field to store path map. */
    const fields = ((unit.config ?? {}) as { fields?: Record<string, IBinding> }).fields ?? {}
    out.push({
      binding: null,
      label: `context:${unit.id}`,
      shape: { kind: 'object', fields: {} },
      children: Object.entries(fields).map(([field, source]) => ({
        binding: { context: unit.id, field },
        label: `context:${unit.id}.${field}`,
        shape: bindingShape(input, source)
      }))
    })
  }
  return out
}

/** Flat entries `<prefix><name>` for each field of `fields`, with `bind(name)` as binding. */
function flatEntries(
  prefix: string,
  fields: Readonly<Record<string, ITypeShape>>,
  bind: (name: string) => IBinding
): IDraftEntry[] {
  return Object.entries(fields).map(([name, shape]) => ({
    binding: bind(name),
    label: `${prefix}${name}`,
    shape
  }))
}

/** Field entries of the enclosing form's model, each with its handles below. */
function fieldHandleEntries(input: IBindingSourceInput, model: string): IDraftEntry[] {
  /** Model shape. */
  const shape = unitShape(input, 'model', model)
  if (shape.kind !== 'object') return []
  /** Entries in field order. */
  const out: IDraftEntry[] = []
  for (const [field, fieldShape] of Object.entries(shape.fields)) {
    out.push({
      binding: { $field: field },
      label: `$field:${field}`,
      shape: fieldShape,
      children: flatEntries(`$field:${field}.`, FIELD_HANDLES, (select) => ({
        $field: field,
        select
      }))
    })
  }
  return out
}

/**
 * Message entries: every key of every messages unit (default namespace without prefix), read from
 * the unit's extracted `locales` table (the shape `/__part/state` and `bindingSourceUnits` give).
 */
function messageEntries(input: IBindingSourceInput): IDraftEntry[] {
  /** Entries in unit and key order. */
  const out: IDraftEntry[] = []
  for (const unit of input.units) {
    if (unit.kind !== 'messages') continue
    /** Catalogs by locale. */
    const catalogs =
      ((unit.config ?? {}) as { locales?: Record<string, Record<string, unknown>> }).locales ?? {}
    /** Namespace prefix of the keys. */
    const prefix = unit.id === DEFAULT_MESSAGES ? '' : `${unit.id}:`
    for (const key of Object.keys(Object.values(catalogs)[0] ?? {}))
      out.push({
        binding: { $t: `${prefix}${key}` },
        label: `$t:${prefix}${key}`,
        shape: STRING_SHAPE
      })
  }
  return out
}

/** Route param entries of `route`. */
function routeEntries(route: string | undefined): IDraftEntry[] {
  return [...(route ?? '').matchAll(ROUTE_PARAM)].map((match) => ({
    binding: { $route: match[1] as string },
    label: `$route:${match[1]}`,
    shape: STRING_SHAPE
  }))
}

/** Item entries of the enclosing template's item shape. */
function itemEntries(input: IBindingSourceInput, source: IBinding | undefined) {
  /** Item shape of the rows source. */
  const item = source === undefined ? undefined : arrayItemShape(bindingShape(input, source))
  return item?.kind === 'object' ? flatEntries('$item:', item.fields, (f) => ({ $item: f })) : []
}

/**
 * Source groups node `input.nodeId` can bind to, in the fixed kind order, omitting empty groups;
 * undefined when the page has no such node.
 */
export function listBindingSources(
  input: IBindingSourceInput
): readonly IBindingSourceGroup[] | undefined {
  /** Scope of the node. */
  const scope = nodeScope(input.page.root, input.nodeId)
  if (scope === undefined) return undefined
  /** Entries of each kind. */
  const byKind: Readonly<Record<BindingSourceKind, readonly IDraftEntry[]>> = {
    store: storeEntries(input),
    derive: deriveEntries(input),
    resource: resourceEntries(input),
    context: contextEntries(input, scope),
    route: routeEntries(input.page.route),
    item: itemEntries(input, scope.itemSource),
    field: scope.formModel === undefined ? [] : fieldHandleEntries(input, scope.formModel),
    form:
      scope.formModel === undefined ? [] : flatEntries('$form:', FORM_STATE, (k) => ({ $form: k })),
    t: messageEntries(input),
    asset: (input.assets ?? []).map((asset) => ({
      binding: { $asset: asset.hash },
      label: `$asset:${asset.hash}`,
      shape: STRING_SHAPE
    }))
  }
  // Fixed bound: the ten source kinds of `BindingSourceKind`.
  return (Object.keys(BindingSourceKind) as BindingSourceKind[])
    .filter((kind) => byKind[kind].length > 0)
    .map((kind) => ({
      kind,
      title: BINDING_SOURCE_TITLES[kind],
      entries: byKind[kind].map((entry) => finishEntry(entry, input.accepts))
    }))
}

/**
 * Public entry of a draft: its type label, its children finished the same way, and `fits` on a
 * bindable entry when the picker names the prop type it writes. Recursion depth is the depth of the
 * typed tree, which the alias guard of the type reader keeps finite.
 */
function finishEntry(entry: IDraftEntry, accepts: IPropSpec | undefined): IBindingSourceEntry {
  return {
    binding: entry.binding,
    label: entry.label,
    type: typeLabel(entry.shape),
    ...(entry.children === undefined
      ? {}
      : { children: entry.children.map((child) => finishEntry(child, accepts)) }),
    ...(accepts === undefined || entry.binding === null
      ? {}
      : { fits: shapeFillsProp(entry.shape, accepts) })
  }
}

/** `<id>` plus `.<path>` when the path is set. */
function withPath(id: string, path: string | undefined): string {
  return path === undefined || path === '' ? id : `${id}.${path}`
}

/**
 * Canonical label of `binding` (`store:orders.loading`, `$field:amount.error`), the text the picker
 * shows on the prop's button; the JSON text for binding kinds without one.
 */
export function bindingSourceLabel(binding: IBinding): string {
  if ('store' in binding) return `store:${withPath(binding.store, binding.select)}`
  if ('derive' in binding) return `derive:${withPath(binding.derive, binding.select)}`
  if ('resource' in binding) {
    const { res, op, path } = splitResource(binding)
    return `resource:${withPath(`${res}.${op}`, resultPath(path) ?? path)}`
  }
  if ('context' in binding) return `context:${binding.context}.${binding.field}`
  if ('rules' in binding)
    return binding.select === undefined
      ? `rules:${binding.rules}`
      : `rules:${binding.rules}#${binding.select}`
  if ('$field' in binding) return `$field:${withPath(binding.$field, binding.select)}`
  if ('$form' in binding) return `$form:${binding.$form}`
  if ('$item' in binding) return `$item:${String(binding.$item)}`
  if ('$route' in binding) return `$route:${String(binding.$route)}`
  if ('$t' in binding) return `$t:${binding.$t}`
  if ('$asset' in binding) return `$asset:${binding.$asset}`
  return JSON.stringify(binding)
}

/**
 * Binding reading field path `path` below what `binding` reads (`items` → `items.length`), for a
 * store, derive or resource source; undefined for other kinds, whose values have no sub-path.
 */
export function bindingAtPath(binding: IBinding, path: string): IBinding | undefined {
  if ('store' in binding) return { ...binding, select: withPath(binding.select, path) }
  if ('resource' in binding && binding.select === undefined)
    return {
      ...binding,
      select: splitResource(binding).path === '' ? `${RESOURCE_DATA}.${path}` : path
    }
  if ('derive' in binding || 'resource' in binding)
    return {
      ...binding,
      select: binding.select === undefined ? path : withPath(binding.select, path)
    }
  return undefined
}
