/**
 * Selection projection: locates the selected node (including DataTable column templates)
 * and builds fine-grained row arrays (`propRows`, `columnRows`, `ariaRows`, `styleRows`, `eventRows`)
 * consumed directly by `pages/editor.json` inspector templates.
 */
import { defineDerive } from '@migaia/part-host'
import { formatResetOn } from '../helpers/draft-ops.ts'
import {
  ARIA_KEYS,
  bindingText,
  buildPartLookup,
  chainOf,
  collectContextsInScope,
  countNodes,
  isBinding,
  isItemBinding,
  locate,
  lookupPart,
  STYLE_PROPS
} from '../helpers/tree.ts'
import type {
  IBinding,
  IBindOption,
  IBoundaryView,
  IColumn,
  IColumnRowItem,
  IEventChainRow,
  IFreeBox,
  ILayerKvRow,
  INode,
  IPage,
  IPropFieldRow,
  ISelectOption,
  IState,
  IUnit
} from '../types.ts'

/** Sentinel value representing an unset Select option. */
const UNSET = '__unset__'
/** Sentinel value representing literal prop mode. */
const LITERAL = '__literal__'
/** Precomputed style property add-dropdown options (compile-time constant list). */
const STYLE_ADD_OPTIONS: readonly ISelectOption[] = STYLE_PROPS.map((k) => ({ value: k, label: k }))
/** Placement keys managed by `StudioFreeBoxRow` rather than generic style rows. */
const PLACEMENT_KEYS = new Set(['x', 'y', 'w', 'h'])

/** Empty selection view model returned when no node is selected. */
function emptySelection() {
  return {
    hasSelection: false,
    nodeId: '',
    partId: '',
    canRemove: false,
    isDataTable: false,
    isTemplateNode: false,
    ownerTableId: '',
    parentFree: false,
    freeBox: { x: '', y: '', w: '', h: '' } as IFreeBox,
    hasProps: false,
    propRows: [] as IPropFieldRow[],
    columnRows: [] as IColumnRowItem[],
    showContext: false,
    contextValue: UNSET,
    contextOptions: [] as ISelectOption[],
    hasAvailableAria: false,
    availableAriaOptions: [] as ISelectOption[],
    ariaRows: [] as ILayerKvRow[],
    styleAddOptions: STYLE_ADD_OPTIONS,
    styleRows: [] as ILayerKvRow[],
    className: '',
    boundary: {
      nodeId: '',
      enabled: false,
      fallback: '',
      fallbackText: '',
      resetOnText: '',
      storeIds: [],
      spec: undefined
    } as IBoundaryView,
    hasEvents: false,
    eventRows: [] as IEventChainRow[]
  }
}

/** Collects categorized units and in-scope bindable options in one O(U) pass. */
function collectProjectMaterials(state: IState, page: IPage, selectedId: string) {
  /** O(1) part lookup table. */
  const partLookup = buildPartLookup(state.units)
  /** Custom cell parts (`role: 'cell'`). */
  const cellParts: IUnit[] = []
  /** Context units available for container assignment. */
  const allContexts: IUnit[] = []
  /** Effect units available in event chains. */
  const effects: IUnit[] = []
  /** Store units available in `set` steps. */
  const storeUnits: IUnit[] = []
  /** Bindable data sources shown in prop dropdowns. */
  const bindOptions: IBindOption[] = []
  /** Ancestor context ids visible at `selectedId`. */
  const inScopeContexts = new Set(collectContextsInScope(page.root, selectedId) ?? [])

  for (const u of state.units) {
    if (u.kind === 'part') {
      if (u.config?.role === 'cell') cellParts.push(u)
    } else if (u.kind === 'context') {
      allContexts.push(u)
      if (inScopeContexts.has(u.id)) {
        for (const field of Object.keys(u.config?.fields ?? {})) {
          const binding: IBinding = { context: u.id, field }
          bindOptions.push({ value: JSON.stringify(binding), label: bindingText(binding), binding })
        }
      }
    } else if (u.kind === 'effect') {
      effects.push(u)
    } else if (u.kind === 'store') {
      storeUnits.push(u)
      for (const field of state.storeShapes[u.id] ?? []) {
        const binding: IBinding = { store: u.id, select: field }
        bindOptions.push({ value: JSON.stringify(binding), label: bindingText(binding), binding })
      }
    } else if (u.kind === 'derive') {
      const binding: IBinding = { derive: u.id }
      bindOptions.push({ value: JSON.stringify(binding), label: bindingText(binding), binding })
      const selBinding = { derive: u.id, select: 'value' } as unknown as IBinding
      bindOptions.push({ value: JSON.stringify(selBinding), label: `derive:${u.id}.value`, binding: selBinding })
    } else if (u.kind === 'messages') {
      const catalogs = (u.config?.catalogs as Record<string, Record<string, string>> | undefined) ?? {}
      const firstLocale = Object.values(catalogs)[0] ?? {}
      for (const msgKey of Object.keys(firstLocale).slice(0, 40)) {
        const tBind = { $t: `${u.id}:${msgKey}` } as unknown as IBinding
        bindOptions.push({ value: JSON.stringify(tBind), label: `$t:${u.id}:${msgKey}`, binding: tBind })
      }
    } else if (u.kind === 'resource') {
      for (const op of Object.keys(u.config?.operations ?? {})) {
        const binding: IBinding = { resource: `${u.id}.${op}` }
        bindOptions.push({ value: JSON.stringify(binding), label: bindingText(binding), binding })
      }
    }
  }
  return { partLookup, cellParts, allContexts, effects, storeUnits, bindOptions }
}

/** Builds per-prop inspector rows excluding `columns` (handled by `columnRows`). */
function buildPropRows(node: INode, partConfig: any, bindOptions: readonly IBindOption[]): IPropFieldRow[] {
  const rows: IPropFieldRow[] = []
  for (const [name, spec] of Object.entries<any>(partConfig?.props ?? {})) {
    if (name === 'columns') continue
    const type = typeof spec === 'string' ? spec : String(spec?.type ?? 'any')
    const options: readonly string[] | undefined = typeof spec === 'object' ? spec?.options : undefined
    const bound = node.bind?.[name]
    const rawValue = node.props?.[name]
    const isItem = isItemBinding(rawValue)
    rows.push({
      name,
      type,
      options,
      bound,
      boundKey: bound ? JSON.stringify(bound) : LITERAL,
      rawValue,
      isItem,
      itemField: isItem ? String(rawValue.$item) : '',
      bindOptions
    })
  }
  return rows
}

/** Builds per-column inspector rows for a DataTable node. */
function buildColumnRows(node: INode, cellParts: readonly IUnit[]): IColumnRowItem[] {
  const columns = Array.isArray(node.props?.columns) ? (node.props.columns as IColumn[]) : []
  const rows: IColumnRowItem[] = []
  for (let i = 0; i < columns.length; i += 1) {
    const col = columns[i]
    rows.push({
      key: `${node.id}-col-${i}`,
      index: i,
      column: col,
      isFirst: i === 0,
      isLast: i === columns.length - 1,
      templateNodeCount: col.template ? countNodes(col.template) : 0,
      cellParts
    })
  }
  return rows
}

/** Builds `aria` and non-placement `style` key-value rows for `StudioLayerKvRow`. */
function buildLayerRows(node: INode): { readonly ariaRows: ILayerKvRow[]; readonly styleRows: ILayerKvRow[] } {
  const ariaRows: ILayerKvRow[] = []
  for (const [key, val] of Object.entries(node.aria ?? {})) {
    const bound = isBinding(val)
    ariaRows.push({
      kind: 'aria',
      key,
      label: `aria-${key}`,
      isBinding: bound,
      displayValue: bound ? JSON.stringify(val) : String(val ?? '')
    })
  }
  const styleRows: ILayerKvRow[] = []
  for (const [key, val] of Object.entries(node.style ?? {})) {
    if (PLACEMENT_KEYS.has(key)) continue
    styleRows.push({ kind: 'style', key, label: key, isBinding: false, displayValue: String(val) })
  }
  return { ariaRows, styleRows }
}

/** Computes the fine-grained inspector view model for the currently selected node. */
export function computeSelection(stores: {
  readonly draft: { readonly page: IPage | undefined; readonly selected: string | undefined }
  readonly project: { readonly state: IState | undefined }
}) {
  const { page, selected } = stores.draft
  const state = stores.project.state
  if (!page || !state || !selected) return emptySelection()

  const located = locate(page.root, selected)
  if (!located) return emptySelection()

  const materials = collectProjectMaterials(state, page, selected)
  const node = located.node
  const partUnit = lookupPart(materials.partLookup, node.part)
  const parentPart = located.parent ? lookupPart(materials.partLookup, located.parent.part) : undefined
  const partConfig = partUnit?.config
  const isRoot = page.root.id === node.id
  const propRows = buildPropRows(node, partConfig, materials.bindOptions)
  const columnRows = buildColumnRows(node, materials.cellParts)
  const { ariaRows, styleRows } = buildLayerRows(node)
  const usedAria = new Set(Object.keys(node.aria ?? {}))
  const availableAriaOptions: ISelectOption[] = ARIA_KEYS.filter((k) => !usedAria.has(k)).map((k) => ({
    value: k,
    label: `aria-${k}`
  }))
  const contextOptions: ISelectOption[] = [
    { value: UNSET, label: '(none)' },
    ...materials.allContexts.map((c) => ({ value: c.id, label: c.id }))
  ]
  const events: readonly string[] = partConfig?.events ?? []
  const eventRows: IEventChainRow[] = events.map((event) => ({
    event,
    chain: node.on?.[event] ? chainOf(node.on[event]) : undefined,
    effects: materials.effects,
    stores: materials.storeUnits,
    storeShapes: state.storeShapes
  }))
  const freeBox: IFreeBox = {
    x: node.style?.x ?? '',
    y: node.style?.y ?? '',
    w: node.style?.w ?? '',
    h: node.style?.h ?? ''
  }
  /** Store ids available in the target project for resolving `store.field` resetOn bindings. */
  const storeIds = materials.storeUnits.map((u) => u.id)
  /** Derived error boundary layer view model for the selected node. */
  const boundary: IBoundaryView = {
    nodeId: node.id,
    enabled: node.boundary !== undefined,
    fallback: node.boundary?.fallback ?? '',
    fallbackText: node.boundary?.fallbackText ?? '',
    resetOnText: formatResetOn(node.boundary?.resetOn),
    storeIds,
    spec: node.boundary
  }

  return {
    hasSelection: true,
    nodeId: node.id,
    partId: node.part,
    canRemove: !isRoot,
    isDataTable: Boolean(partConfig?.props?.columns),
    isTemplateNode: located.ownerTable !== undefined,
    ownerTableId: located.ownerTable?.id ?? '',
    parentFree: parentPart?.config?.layout === 'free',
    freeBox,
    hasProps: propRows.length > 0,
    propRows,
    columnRows,
    showContext: partConfig?.container === true && materials.allContexts.length > 0,
    contextValue: node.context ?? UNSET,
    contextOptions,
    hasAvailableAria: availableAriaOptions.length > 0,
    availableAriaOptions,
    ariaRows,
    styleAddOptions: STYLE_ADD_OPTIONS,
    styleRows,
    className: (node as { readonly className?: string }).className ?? '',
    boundary,
    hasEvents: eventRows.length > 0,
    eventRows
  }
}

export default defineDerive({
  reads: ['draft.page', 'draft.selected', 'project.state'],
  compute: 'computeSelection'
})
