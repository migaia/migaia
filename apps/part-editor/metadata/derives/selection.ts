/**
 * Selection projection: locates the selected node (including DataTable column templates) and builds
 * fine-grained row arrays (`propRows`, `columnRows`, `ariaRows`, `styleRows`, `eventRows`) consumed
 * directly by `pages/editor.json` inspector templates.
 */
import { defineDerive, normalizeUiLocale, resolvePartDisplayInfo } from '@migaia/part-host'
import { instanceParamRows } from '@migaia/part-plugin-studio'
import { datasetRows } from '../helpers/dataset-keys.ts'
import { formatResetOn } from '../helpers/draft-ops.ts'
import { addableEvents, handledEvents } from '../helpers/event-options.ts'
import { holdsOnlySlots } from '../helpers/layout-page.ts'
import { studioMessages } from '../messages/studio.ts'
import {
  buildColumnRows,
  buildLayerRows,
  buildPropRows,
  collectProjectMaterials,
  emptySelection,
  STYLE_ADD_OPTIONS,
  UNSET
} from '../helpers/selection-rows.ts'
import { ARIA_KEYS, chainOf, locate, lookupPart } from '../helpers/tree.ts'
import type {
  IBoundaryView,
  IEventChainRow,
  IFreeBox,
  IPage,
  ISelectOption,
  IState
} from '../types.ts'

/** Computes the fine-grained inspector view model for the currently selected node. */
export function computeSelection(stores: {
  readonly draft: { readonly page: IPage | undefined; readonly selected: string | undefined }
  readonly project: { readonly state: IState | undefined }
  readonly ui?: { readonly locale?: 'en' | 'zh'; readonly addedEvents?: readonly string[] }
}) {
  const { page, selected } = stores.draft
  const state = stores.project.state
  const locale = normalizeUiLocale(stores.ui?.locale)
  if (!page || !state || !selected) return emptySelection()

  const located = locate(page.root, selected)
  if (!located) return emptySelection()

  const materials = collectProjectMaterials(state, page, selected)
  const node = located.node
  const partUnit = lookupPart(materials.partLookup, node.part)
  const parentPart = located.parent
    ? lookupPart(materials.partLookup, located.parent.part)
    : undefined
  const partConfig = partUnit?.config
  const isRoot = page.root.id === node.id
  const propRows = buildPropRows(node, partConfig, materials.bindOptions, state.units)
  /** Fragment the node instantiates, if it is a fragment instance. */
  const fragment =
    node.fragment === undefined ? undefined : state.fragments?.find((f) => f.id === node.fragment)
  /** Parameters of a fragment instance, edited in the Content section. */
  const fragmentParams = instanceParamRows(
    fragment?.definition.props,
    node.props,
    materials.messageUnits
  )
  const columnRows = buildColumnRows(node, materials.cellParts)
  const { ariaRows, styleRows } = buildLayerRows(node)
  const usedAria = new Set([...Object.keys(node.aria ?? {}), 'label'])
  const availableAriaOptions: ISelectOption[] = ARIA_KEYS.filter((k) => !usedAria.has(k)).map(
    (k) => ({
      value: k,
      label: `aria-${k}`
    })
  )
  const catalog = studioMessages[locale] ?? studioMessages.en
  const contextOptions: ISelectOption[] = [
    { value: UNSET, label: catalog.noneLabel },
    ...materials.allContexts.map((c) => ({
      value: c.id,
      label: resolvePartDisplayInfo({ id: c.id, config: c.config }, locale).label
    }))
  ]
  const partEvents: readonly string[] = partConfig?.events ?? []
  /** Events with a row: declared by the part, handled on the node, or just added. */
  const events = handledEvents(partEvents, node.on, node.id, stores.ui?.addedEvents ?? [])
  /** Events the event adder offers: the part's and the standard DOM events without a row. */
  const addEventOptions = addableEvents(partEvents, events)
  const eventRows: IEventChainRow[] = events.map((event) => ({
    event,
    chain: node.on?.[event] ? chainOf(node.on[event]) : undefined,
    effects: materials.effects,
    stores: materials.storeUnits,
    resources: materials.resources,
    messageUnits: materials.messageUnits,
    storeShapes: state.storeShapes
  }))
  const freeBox: IFreeBox = {
    x: node.style?.x ?? '',
    y: node.style?.y ?? '',
    w: node.style?.w ?? '',
    h: node.style?.h ?? ''
  }
  const storeIds = materials.storeUnits.map((u) => u.id)
  const boundary: IBoundaryView = {
    nodeId: node.id,
    enabled: node.boundary !== undefined,
    fallback: node.boundary?.fallback ?? '',
    fallbackText: node.boundary?.fallbackText ?? '',
    resetOnText: formatResetOn(node.boundary?.resetOn),
    storeIds,
    spec: node.boundary
  }

  const partDisplay = resolvePartDisplayInfo({ id: node.part, config: partConfig }, locale)
  const isDataTable = Boolean(partConfig?.props?.columns)
  const showContext = partConfig?.container === true && materials.allContexts.length > 0
  const hasData = isDataTable || showContext

  return {
    hasSelection: true,
    nodeId: node.id,
    partId: node.part,
    partDisplayName: partDisplay.label,
    partNameVariant: partDisplay.hasTitle ? 'body' : 'mono',
    isContainer: partConfig?.container === true && !holdsOnlySlots(node),
    canRemove: !isRoot,
    isDataTable,
    isTemplateNode: located.ownerTable !== undefined,
    ownerTableId: located.ownerTable?.id ?? '',
    parentFree: parentPart?.config?.layout === 'free',
    freeBox,
    hasProps: propRows.length > 0,
    emptyContent: propRows.length === 0 && fragmentParams.length === 0,
    emptyData: !hasData,
    emptyInteractions: eventRows.length === 0 && addEventOptions.length === 0,
    addEventOptions,
    dataRows: datasetRows(node.data ?? {}),
    propRows,
    hasFragmentParams: fragmentParams.length > 0,
    fragmentParams,
    columnRows,
    showContext,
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
  reads: ['draft.page', 'draft.selected', 'project.state', 'ui.locale', 'ui.addedEvents'],
  compute: 'computeSelection'
})
