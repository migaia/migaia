/** Pure inspector row builders for studio selection projections. */
import type { IFragmentParamRow } from './fragments.ts'
import { HIDDEN_INSPECTOR_PROPS } from './human-labels.ts'
import { isEditableTextProp, resolveI18nField } from './i18n-catalog.ts'
import {
  bindingText,
  buildPartLookup,
  collectContextsInScope,
  countNodes,
  isBinding,
  isItemBinding,
  STYLE_PROPS
} from './tree.ts'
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
} from '../helpers/types.ts'

/** Sentinel value representing an unset Select option. */
export const STUDIO_UNSET = '__unset__'
/** Sentinel value representing literal prop mode. */
export const STUDIO_LITERAL = '__literal__'
/** Precomputed style property add-dropdown options (compile-time constant list). */
export const STUDIO_STYLE_ADD_OPTIONS: readonly ISelectOption[] = STYLE_PROPS.map((k) => ({
  value: k,
  label: k
}))
/** Placement keys managed by `StudioFreeBoxRow` rather than generic style rows. */
const PLACEMENT_KEYS = new Set(['x', 'y', 'w', 'h'])

/** Empty selection view model returned when no node is selected. */
export function emptySelection() {
  return {
    hasSelection: false,
    nodeId: '',
    partId: '',
    partDisplayName: '',
    partNameVariant: 'body',
    canRemove: false,
    isDataTable: false,
    isTemplateNode: false,
    ownerTableId: '',
    parentFree: false,
    freeBox: { x: '', y: '', w: '', h: '' } as IFreeBox,
    hasProps: false,
    emptyContent: true,
    emptyData: true,
    emptyInteractions: true,
    propRows: [] as IPropFieldRow[],
    hasFragmentParams: false,
    fragmentParams: [] as IFragmentParamRow[],
    columnRows: [] as IColumnRowItem[],
    showContext: false,
    contextValue: STUDIO_UNSET,
    contextOptions: [] as ISelectOption[],
    hasAvailableAria: false,
    availableAriaOptions: [] as ISelectOption[],
    ariaRows: [] as ILayerKvRow[],
    styleAddOptions: STUDIO_STYLE_ADD_OPTIONS,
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
export function collectProjectMaterials(state: IState, page: IPage, selectedId: string) {
  const partLookup = buildPartLookup(state.units)
  const cellParts: IUnit[] = []
  const allContexts: IUnit[] = []
  const effects: IUnit[] = []
  const storeUnits: IUnit[] = []
  /** Resource units, offered by step forms with a resource argument. */
  const resources: IUnit[] = []
  /** Message catalog units, offered by step forms with a message argument. */
  const messageUnits: IUnit[] = []
  const bindOptions: IBindOption[] = []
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
      bindOptions.push({
        value: JSON.stringify(selBinding),
        label: `derive:${u.id}.value`,
        binding: selBinding
      })
    } else if (u.kind === 'messages') {
      messageUnits.push(u)
      const catalogs =
        (u.config?.catalogs as Record<string, Record<string, string>> | undefined) ?? {}
      const firstLocale = Object.values(catalogs)[0] ?? {}
      for (const msgKey of Object.keys(firstLocale).slice(0, 40)) {
        const tBind = { $t: `${u.id}:${msgKey}` } as unknown as IBinding
        bindOptions.push({
          value: JSON.stringify(tBind),
          label: `$t:${u.id}:${msgKey}`,
          binding: tBind
        })
      }
    } else if (u.kind === 'resource') {
      resources.push(u)
      for (const op of Object.keys(u.config?.operations ?? {})) {
        const binding: IBinding = { resource: `${u.id}.${op}` }
        bindOptions.push({ value: JSON.stringify(binding), label: bindingText(binding), binding })
      }
    }
  }
  return {
    partLookup,
    cellParts,
    allContexts,
    effects,
    storeUnits,
    resources,
    messageUnits,
    bindOptions
  }
}

/** Builds per-prop inspector rows excluding `columns` (handled by `columnRows`). */
export function buildPropRows(
  node: INode,
  partConfig: any,
  bindOptions: readonly IBindOption[],
  units?: readonly IUnit[]
): IPropFieldRow[] {
  const rows: IPropFieldRow[] = []
  for (const [name, spec] of Object.entries<any>(partConfig?.props ?? {})) {
    if (HIDDEN_INSPECTOR_PROPS.has(name)) continue
    const type = typeof spec === 'string' ? spec : String(spec?.type ?? 'any')
    const options: readonly string[] | undefined =
      typeof spec === 'object' ? spec?.options : undefined
    const optionLabels:
      | Readonly<Record<string, string | Readonly<Record<string, string>>>>
      | undefined = typeof spec === 'object' ? spec?.optionLabels : undefined
    const bound = node.bind?.[name]
    const rawValue = node.props?.[name]
    const isItem = isItemBinding(rawValue)
    const isTextProp = !bound && !isItem && isEditableTextProp(name, type, options, rawValue)
    const i18n = isTextProp ? resolveI18nField(units, rawValue) : undefined
    rows.push({
      nodeId: node.id,
      name,
      type,
      options,
      optionLabels,
      bound,
      boundKey: bound ? JSON.stringify(bound) : STUDIO_LITERAL,
      rawValue,
      isItem,
      itemField: isItem ? String(rawValue.$item) : '',
      isTextProp,
      ...(i18n
        ? { i18nZh: i18n.zh, i18nEn: i18n.en, i18nKey: i18n.refKey, i18nUnitId: i18n.unitId }
        : {}),
      bindOptions
    })
  }
  return rows
}

/** Builds per-column inspector rows for a DataTable node. */
export function buildColumnRows(node: INode, cellParts: readonly IUnit[]): IColumnRowItem[] {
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

/** Builds `aria` (excluding `label`, edited via `StudioA11yEditor`) and non-placement `style` rows. */
export function buildLayerRows(node: INode): {
  readonly ariaRows: ILayerKvRow[]
  readonly styleRows: ILayerKvRow[]
} {
  const ariaRows: ILayerKvRow[] = []
  for (const [key, val] of Object.entries(node.aria ?? {})) {
    if (key === 'label') continue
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
