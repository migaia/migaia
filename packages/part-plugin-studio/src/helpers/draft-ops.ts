/**
 * Declared pure helper unit (`defineHelper`): immutable page-draft patch, insert, remove,
 * free-move, column-row, and event-chain operations used by studio effects and rows.
 */
import {
  DEFAULT_UI_LOCALE,
  normalizeUiLocale,
  resolveLocalizedExampleProps,
  type IPartMessageCatalogs
} from '@migaia/part-host'
import type {
  IBinding,
  IBoundarySpec,
  IChain,
  IColumn,
  IModifier,
  INode,
  INodePatch,
  IPage,
  IStep,
  IUnit
} from './types.ts'
import { isEditableTextProp } from '../studio-helpers/i18n-catalog.ts'
import { applyNodeExtrasPatch } from './structure-ops.ts'
import { clone, FREE_AXES, freshId, inferColumns, liveRow, locate } from './tree.ts'

/** Sentinel value representing an unset optional Select value. */
const UNSET_SENTINEL = '__unset__'

/**
 * Style value stored for `name`: a free placement axis typed as text (a number field emits text) is
 * stored as a number, as the free layout reads it; other style values stay as written.
 */
function freeAxisValue(name: string, value: string | number): string | number {
  // Bounded: FREE_AXES has 4 entries.
  if (typeof value !== 'string' || !(FREE_AXES as readonly string[]).includes(name)) return value
  /** Typed number. */
  const n = Number(value)
  return Number.isFinite(n) ? n : value
}

/**
 * Applies a single column-row mutation (`column-add`, `column-update`, `column-move`,
 * `column-remove`).
 */
function applyColumnOp(node: INode, patch: INodePatch): boolean {
  /** Current column list copied for immutable update. */
  const cols = [...((node.props?.columns as IColumn[] | undefined) ?? [])]
  if (patch.op === 'column-add') {
    cols.push({ field: 'field', header: 'Column', format: 'text' })
    node.props = { ...node.props, columns: cols }
    return true
  }
  if (patch.op === 'column-update') {
    const existing = cols[patch.index]
    if (!existing) return false
    if (patch.clearCustom) {
      const { cell: _c, cellProps: _cp, ...rest } = existing
      cols[patch.index] = { ...rest, ...patch.patch }
    } else {
      cols[patch.index] = { ...existing, ...patch.patch }
    }
    node.props = { ...node.props, columns: cols }
    return true
  }
  if (patch.op === 'column-move') {
    /** Destination index after shifting by `delta`. */
    const target = patch.index + patch.delta
    if (patch.index < 0 || patch.index >= cols.length || target < 0 || target >= cols.length)
      return false
    const moved = cols[patch.index]
    cols[patch.index] = cols[target]
    cols[target] = moved
    node.props = { ...node.props, columns: cols }
    return true
  }
  if (patch.op === 'column-remove') {
    if (patch.index < 0 || patch.index >= cols.length) return false
    node.props = { ...node.props, columns: cols.filter((_, i) => i !== patch.index) }
    return true
  }
  return false
}

/**
 * Moves step `from` to index `to` inside the list at `path` of the cloned node's chain for `event`.
 * Returns false when the path does not reach a list or an index is out of range.
 */
function moveChainStep(
  node: INode,
  patch: Extract<INodePatch, { readonly op: 'event-step-move' }>
): boolean {
  /** Current value along the path, starting at the stored chain. */
  let holder: unknown = node.on?.[patch.event]
  for (const key of patch.path) {
    if (holder === null || typeof holder !== 'object') return false
    holder = (holder as Record<string | number, unknown>)[key]
  }
  if (!Array.isArray(holder)) return false
  if (patch.from < 0 || patch.from >= holder.length || patch.to < 0 || patch.to >= holder.length)
    return false
  /** Step taken out of the list. */
  const [moved] = holder.splice(patch.from, 1)
  holder.splice(patch.to, 0, moved)
  return true
}

/** Applies a structured patch to `nodeId` inside a cloned page and returns the next page. */
export function applyNodePatch(page: IPage, nodeId: string, patch: INodePatch): IPage | undefined {
  /** Deep-cloned draft mutated locally before returning. */
  const next = clone(page)
  /** Located target node inside the cloned draft. */
  const hit = locate(next.root, nodeId)
  if (!hit) return undefined
  /** Mutable target node reference. */
  const node = hit.node

  if (patch.op === 'prop') {
    if (node.bind) delete node.bind[patch.name]
    if (node.bind && Object.keys(node.bind).length === 0) delete node.bind
    node.props = { ...node.props, [patch.name]: patch.value }
  } else if (patch.op === 'bind') {
    if (patch.binding === undefined) {
      if (node.bind) delete node.bind[patch.name]
      if (node.bind && Object.keys(node.bind).length === 0) delete node.bind
    } else {
      if (node.props) delete node.props[patch.name]
      if (node.props && Object.keys(node.props).length === 0) delete node.props
      node.bind = { ...node.bind, [patch.name]: patch.binding }
    }
  } else if (patch.op === 'aria') {
    node.aria = { ...node.aria, [patch.name]: patch.value }
  } else if (patch.op === 'remove-aria') {
    if (node.aria) {
      delete node.aria[patch.name]
      if (Object.keys(node.aria).length === 0) delete node.aria
    }
  } else if (patch.op === 'style') {
    node.style = { ...node.style }
    if (patch.value === undefined || patch.value === '') delete node.style[patch.name]
    else node.style[patch.name] = freeAxisValue(patch.name, patch.value)
    if (Object.keys(node.style).length === 0) delete node.style
  } else if (patch.op === 'context') {
    if (patch.value && patch.value !== UNSET_SENTINEL) node.context = patch.value
    else delete node.context
  } else if (patch.op === 'columns') {
    node.props = { ...node.props, columns: patch.columns }
  } else if (
    patch.op === 'column-add' ||
    patch.op === 'column-update' ||
    patch.op === 'column-move' ||
    patch.op === 'column-remove'
  ) {
    if (!applyColumnOp(node, patch)) return undefined
  } else if (patch.op === 'infer-columns') {
    const sample = liveRow(node)
    if (!sample) return undefined
    node.props = { ...node.props, columns: inferColumns(sample) }
  } else if (patch.op === 'event-chain') {
    node.on = { ...node.on }
    if (!patch.chain || patch.chain.steps.length === 0) delete node.on[patch.event]
    else node.on[patch.event] = patch.chain
    if (Object.keys(node.on).length === 0) delete node.on
  } else if (patch.op === 'event-step-move') {
    if (!moveChainStep(node, patch)) return undefined
  } else if (patch.op === 'boundary') {
    if (patch.boundary === undefined) delete node.boundary
    else node.boundary = normalizeBoundary(patch.boundary)
  } else {
    applyNodeExtrasPatch(node, patch)
  }

  return next
}

/**
 * True when example value `value` of prop `key` is human-facing text a dropped node should show: a
 * text prop by the inspector's rule, read from the declared spec `def` (a type name or a `{ type,
 * options }` object) or, for an undeclared prop, from the value itself.
 */
function isExampleText(key: string, def: unknown, value: unknown): boolean {
  if (typeof value !== 'string') return false
  if (typeof def === 'string') return isEditableTextProp(key, def, undefined, value)
  if (def !== null && typeof def === 'object') {
    /** Declared prop spec object. */
    const spec = def as { readonly type?: unknown; readonly options?: readonly string[] }
    return isEditableTextProp(key, String(spec.type ?? ''), spec.options, value)
  }
  return isEditableTextProp(key, 'string', undefined, value)
}

/**
 * Resolves initial props for a newly dropped part generically from declared `props[k].default` and
 * the first text prop of the part's first `editor.examples` / `examples` entry in `locale` (zero
 * part-id branching), so the node shows content. The rest of the example (further texts such as a
 * tooltip title, test ids, classes, icons, sizes, sample data) is preview material and stays out of
 * page metadata.
 */
function buildDefaultNodeProps(
  partUnit: IUnit,
  locale: string,
  messages?: IPartMessageCatalogs
): Record<string, unknown> {
  /** Accumulated initial prop values for the inserted node. */
  const props: Record<string, unknown> = {}
  /** Part configuration record from `/__part/state`. */
  const cfg = (partUnit.config ?? {}) as Readonly<Record<string, unknown>>
  /** Declared prop schema map when present on the part definition. */
  const declaredProps =
    cfg.props !== null && typeof cfg.props === 'object' && !Array.isArray(cfg.props)
      ? (cfg.props as Readonly<Record<string, unknown>>)
      : undefined
  if (declaredProps !== undefined) {
    for (const [key, def] of Object.entries(declaredProps)) {
      if (
        def !== null &&
        typeof def === 'object' &&
        'default' in def &&
        (def as { readonly default?: unknown }).default !== undefined
      ) {
        props[key] = (def as { readonly default: unknown }).default
      }
    }
  }
  /** Editor display metadata sub-object when declared on the part. */
  const editorMeta =
    cfg.editor !== null && typeof cfg.editor === 'object' && !Array.isArray(cfg.editor)
      ? (cfg.editor as Readonly<Record<string, unknown>>)
      : undefined
  /** Declared example prop lists (`editor.examples` preferred over top-level `examples`). */
  const rawExamples = editorMeta?.examples ?? cfg.examples
  /** First declared example prop map used to give dropped nodes visible default content. */
  const firstExample =
    Array.isArray(rawExamples) &&
    rawExamples[0] !== null &&
    typeof rawExamples[0] === 'object' &&
    !Array.isArray(rawExamples[0])
      ? (rawExamples[0] as Readonly<Record<string, unknown>>)
      : undefined
  if (firstExample === undefined) return props
  /** Example props resolved into the active locale. */
  const resolvedExample = resolveLocalizedExampleProps(firstExample, locale, messages)
  /** Restrict example keys to declared props when the part declares a non-empty prop schema. */
  const enforceDeclared = declaredProps !== undefined && Object.keys(declaredProps).length > 0
  for (const [key, value] of Object.entries(resolvedExample)) {
    if (key === 'children' || props[key] !== undefined) continue
    if (enforceDeclared && !(key in declaredProps!)) continue
    if (!isExampleText(key, declaredProps?.[key], value)) continue
    props[key] = value
    break
  }
  return props
}

/**
 * Inserts a new node for `partUnit` into `parentId` (at optional `insertIndex`, defaulting to last
 * child, with optional free-layout position and locale-resolved default content from
 * `editor.examples`).
 */
export function applyInsertNode(
  page: IPage,
  partUnit: IUnit,
  parentId: string,
  at?: { readonly x: number; readonly y: number },
  locale: string = DEFAULT_UI_LOCALE,
  messages?: IPartMessageCatalogs,
  insertIndex?: number
): { readonly page: IPage; readonly newId: string; readonly createdNode: INode } | undefined {
  /** Deep-cloned draft page. */
  const next = clone(page)
  /** Destination container node. */
  const parent = locate(next.root, parentId)?.node
  if (!parent) return undefined
  /** Unique id generated for the inserted node. */
  const newId = freshId(next.root, partUnit.id)
  /** Initial props resolved from declared defaults and localized `editor.examples[0]`. */
  const props = buildDefaultNodeProps(partUnit, normalizeUiLocale(locale), messages)
  /** Newly constructed node metadata entry. */
  const created: INode = {
    id: newId,
    part: partUnit.id,
    ...(Object.keys(props).length > 0 ? { props } : {}),
    ...(at ? { style: { x: at.x, y: at.y } } : {})
  }
  /** Existing sibling list before inserting `created`. */
  const siblings = [...(parent.children ?? [])]
  /** Clamped insertion index (appends at end when omitted). */
  const idx =
    insertIndex === undefined
      ? siblings.length
      : Math.max(0, Math.min(siblings.length, Math.trunc(insertIndex)))
  siblings.splice(idx, 0, created)
  parent.children = siblings
  return { page: next, newId, createdNode: created }
}

/**
 * Deletes the slot of `owner` that holds node `nodeId`, dropping an emptied `slots` map. Returns
 * false when no slot of `owner` holds that node.
 */
function removeSlotNode(owner: INode, nodeId: string): boolean {
  /** Slot name holding the node, if any. */
  const name = Object.keys(owner.slots ?? {}).find((key) => owner.slots?.[key]?.id === nodeId)
  if (name === undefined) return false
  /** Remaining slots. */
  const { [name]: _removed, ...rest } = owner.slots ?? {}
  if (Object.keys(rest).length === 0) delete owner.slots
  else owner.slots = rest
  return true
}

/**
 * Removes `nodeId` from the page tree (or clears a column template root) and returns the next
 * selection id.
 */
export function applyRemoveNode(
  page: IPage,
  nodeId: string
): { readonly page: IPage; readonly nextSelected: string } | undefined {
  if (page.root.id === nodeId) return undefined
  /** Deep-cloned draft page. */
  const next = clone(page)
  /** Located target node and its parent or owning table. */
  const hit = locate(next.root, nodeId)
  if (!hit) return undefined
  if (hit.parent) {
    if (!removeSlotNode(hit.parent, nodeId))
      hit.parent.children = (hit.parent.children ?? []).filter((c) => c.id !== nodeId)
    return { page: next, nextSelected: hit.parent.id }
  }
  if (hit.ownerTable && hit.columnIndex !== undefined) {
    const cols = [...((hit.ownerTable.props?.columns as IColumn[] | undefined) ?? [])]
    const col = cols[hit.columnIndex]
    if (col) {
      const { template: _removed, ...rest } = col
      cols[hit.columnIndex] = rest
      hit.ownerTable.props = { ...hit.ownerTable.props, columns: cols }
    }
    return { page: next, nextSelected: hit.ownerTable.id }
  }
  return undefined
}

/** Updates free-layout `x`/`y` coordinates of `nodeId` inside `page`. */
export function applyMoveFreeNode(
  page: IPage,
  nodeId: string,
  x: number,
  y: number
): IPage | undefined {
  /** Deep-cloned draft page. */
  const next = clone(page)
  /** Located target node. */
  const hit = locate(next.root, nodeId)
  if (!hit) return undefined
  hit.node.style = { ...hit.node.style, x, y }
  return next
}

/** Returns `undefined` when a chain has zero steps, otherwise returns the chain unchanged. */
export function normalizeChain(chain: IChain): IChain | undefined {
  return chain.steps.length === 0 ? undefined : chain
}

/** Appends a modifier (`debounce`, `throttle`, or `once`) to an event chain. */
export function addChainModifier(
  chain: IChain,
  use: 'debounce' | 'throttle' | 'once'
): IChain | undefined {
  const mod: IModifier = use === 'once' ? { use } : { use, ms: 300 }
  return normalizeChain({ ...chain, modifiers: [...(chain.modifiers ?? []), mod] })
}

/** Removes a modifier at `index` from an event chain. */
export function removeChainModifier(chain: IChain, index: number): IChain | undefined {
  const next = (chain.modifiers ?? []).filter((_, i) => i !== index)
  return normalizeChain({ ...chain, modifiers: next.length > 0 ? next : undefined })
}

/** Updates the millisecond delay of modifier `index` in an event chain. */
export function updateChainModifierMs(
  chain: IChain,
  index: number,
  ms: number
): IChain | undefined {
  const next = (chain.modifiers ?? []).map((m, i) => (i === index ? { ...m, ms } : m))
  return normalizeChain({ ...chain, modifiers: next })
}

/** Appends a step to an event chain. */
export function appendChainStep(chain: IChain, step: IStep): IChain | undefined {
  return normalizeChain({ ...chain, steps: [...chain.steps, step] })
}

/** Replaces step `index` in an event chain. */
export function replaceChainStep(chain: IChain, index: number, step: IStep): IChain | undefined {
  return normalizeChain({ ...chain, steps: chain.steps.map((s, i) => (i === index ? step : s)) })
}

/** Removes step `index` from an event chain. */
export function removeChainStep(chain: IChain, index: number): IChain | undefined {
  return normalizeChain({ ...chain, steps: chain.steps.filter((_, i) => i !== index) })
}

/** Strips empty optional fields from a node `boundary` spec while preserving `{}` when enabled. */
export function normalizeBoundary(spec: IBoundarySpec): IBoundarySpec {
  /** Normalized boundary object carrying only populated fields. */
  const next: IBoundarySpec = {}
  if (spec.fallback !== undefined && spec.fallback.length > 0) next.fallback = spec.fallback
  if (spec.fallbackText !== undefined && spec.fallbackText.length > 0)
    next.fallbackText = spec.fallbackText
  if (spec.fallbackTitle !== undefined && spec.fallbackTitle.length > 0)
    next.fallbackTitle = spec.fallbackTitle
  if (spec.resetLabel !== undefined && spec.resetLabel.length > 0) next.resetLabel = spec.resetLabel
  if (spec.resetOn !== undefined && spec.resetOn.length > 0) next.resetOn = [...spec.resetOn]
  return next
}

/** Formats one `boundary.resetOn` entry (`string | IBinding`) as compact editable text. */
export function formatResetOnEntry(entry: string | IBinding): string {
  if (typeof entry === 'string') return entry
  if ('store' in entry) return `${entry.store}.${entry.select}`
  if ('derive' in entry)
    return entry.select ? `derive:${entry.derive}.${entry.select}` : `derive:${entry.derive}`
  if ('context' in entry) return `context:${entry.context}.${entry.field}`
  if ('resource' in entry)
    return entry.select
      ? `resource:${entry.resource}.${entry.select}`
      : `resource:${entry.resource}`
  if ('hook' in entry)
    return entry.field ? `hook:${entry.hook}.${entry.field}` : `hook:${entry.hook}`
  return `i18n:${entry.$t}`
}

/** Formats a `boundary.resetOn` list into a comma-separated string for inspector display. */
export function formatResetOn(resetOn: readonly (string | IBinding)[] | undefined): string {
  if (!resetOn || resetOn.length === 0) return ''
  return resetOn.map((entry) => formatResetOnEntry(entry)).join(', ')
}

/**
 * Parses a single trimmed `resetOn` token into an `IBinding` (when matching a known store/prefix)
 * or literal key.
 */
export function parseResetOnToken(token: string, storeIds: ReadonlySet<string>): string | IBinding {
  if (token.startsWith('derive:')) {
    /** Derive reference body after the `derive:` prefix. */
    const body = token.slice(7)
    /** Optional dot separator between derive id and field selector. */
    const dot = body.indexOf('.')
    if (dot > 0 && dot < body.length - 1)
      return { derive: body.slice(0, dot), select: body.slice(dot + 1) }
    if (body.length > 0) return { derive: body }
  }
  if (token.startsWith('context:')) {
    /** Context reference body after the `context:` prefix. */
    const body = token.slice(8)
    /** Dot separator between context id and field name. */
    const dot = body.indexOf('.')
    if (dot > 0 && dot < body.length - 1)
      return { context: body.slice(0, dot), field: body.slice(dot + 1) }
  }
  if (token.startsWith('resource:')) {
    /** Resource reference body after the `resource:` prefix. */
    const body = token.slice(9)
    /** Optional dot separator between resource op and field selector. */
    const dot = body.indexOf('.')
    if (dot > 0 && dot < body.length - 1)
      return { resource: body.slice(0, dot), select: body.slice(dot + 1) }
    if (body.length > 0) return { resource: body }
  }
  if (token.startsWith('hook:')) {
    /** Hook reference body after the `hook:` prefix. */
    const body = token.slice(5)
    /** Optional dot separator between hook alias and field name. */
    const dot = body.indexOf('.')
    if (dot > 0 && dot < body.length - 1)
      return { hook: body.slice(0, dot), field: body.slice(dot + 1) }
    if (body.length > 0) return { hook: body }
  }
  /** Dot separator for shorthand `<store>.<field>` store-field reset bindings. */
  const dot = token.indexOf('.')
  if (dot > 0 && dot < token.length - 1) {
    /** Candidate store id before the first dot. */
    const store = token.slice(0, dot)
    /** Candidate store field selector after the first dot. */
    const select = token.slice(dot + 1)
    if (storeIds.has(store) && select.length > 0) return { store, select }
  }
  return token
}

/**
 * Parses comma-separated `resetOn` input text into a normalized `(string | IBinding)[]` array in
 * O(N).
 */
export function parseResetOn(
  text: string,
  storeIds: ReadonlySet<string>
): readonly (string | IBinding)[] {
  /** Parsed resetOn items accumulated in input order. */
  const items: (string | IBinding)[] = []
  for (const part of text.split(',')) {
    /** Trimmed candidate reset key or binding token. */
    const token = part.trim()
    if (token.length === 0) continue
    items.push(parseResetOnToken(token, storeIds))
  }
  return items
}
