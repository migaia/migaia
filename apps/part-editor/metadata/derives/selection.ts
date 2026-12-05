/**
 * Selection projection: locates the selected node (including DataTable column templates) and builds
 * fine-grained row arrays (`ariaRows`, `styleRows`) consumed directly by `pages/editor.json`
 * inspector templates.
 */
import { defineDerive, normalizeUiLocale, resolvePartDisplayInfo } from '@migaia/part-host'
import { FREE_AXES, instanceParamRows } from '@migaia/part-plugin-studio'
import { datasetRows } from '../helpers/dataset-keys.ts'
import { addableEvents, eventOptions, handledEvents } from '../helpers/event-options.ts'
import { holdsOnlySlots } from '../helpers/layout-page.ts'
import { studioMessages } from '../messages/studio.ts'
import {
  buildLayerRows,
  buildPropRows,
  collectProjectMaterials,
  emptySelection,
  STYLE_ADD_OPTIONS,
  UNSET
} from '../helpers/selection-rows.ts'
import { ARIA_KEYS, locate, lookupPart } from '../helpers/tree.ts'
import { isProjectReadOnly } from '../helpers/project-access.ts'
import type { IFreeBoxRow, IPage, IProjectSummary, ISelectOption, IState } from '../types.ts'

/** Computes the fine-grained inspector view model for the currently selected node. */
export function computeSelection(stores: {
  readonly draft: { readonly page: IPage | undefined; readonly selected: string | undefined }
  readonly project: {
    readonly state: IState | undefined
    readonly projectId?: string
    readonly projects?: readonly IProjectSummary[]
  }
  readonly ui?: { readonly locale?: 'en' | 'zh'; readonly addedEvents?: readonly string[] }
}) {
  const { page, selected } = stores.draft
  const state = stores.project.state
  const locale = normalizeUiLocale(stores.ui?.locale)
  if (!page || !state || !selected) return emptySelection()

  const located = locate(page.root, selected)
  if (!located) return emptySelection()

  const materials = collectProjectMaterials(state)
  const node = located.node
  const partUnit = lookupPart(materials.partLookup, node.part)
  const parentPart = located.parent
    ? lookupPart(materials.partLookup, located.parent.part)
    : undefined
  const partConfig = partUnit?.config
  const isRoot = page.root.id === node.id
  const propRows = buildPropRows(node, partConfig, state.units)
  /** Fragment the node instantiates, if it is a fragment instance. */
  const fragment =
    node.fragment === undefined ? undefined : state.fragments?.find((f) => f.id === node.fragment)
  /** Parameters of a fragment instance, edited in the Content section. */
  const fragmentParams = instanceParamRows(
    fragment?.definition.props,
    node.props,
    materials.messageUnits
  )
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
  const addEventOptions = eventOptions(addableEvents(partEvents, events), catalog)
  /**
   * One field per free placement axis with the value stored on the node. Bounded: FREE_AXES has 4
   * entries.
   */
  const freeBoxRows: IFreeBoxRow[] = FREE_AXES.map((axis) => ({
    axis,
    value: String(node.style?.[axis] ?? '')
  }))

  const partDisplay = resolvePartDisplayInfo({ id: node.part, config: partConfig }, locale)
  const isDataTable = Boolean(partConfig?.props?.columns)
  const showContext = partConfig?.container === true && materials.allContexts.length > 0
  /** True when the node holds children, so it can hold a list template and a generated form. */
  const isContainer = partConfig?.container === true && !holdsOnlySlots(node)
  const hasData = isDataTable || showContext || isContainer

  return {
    hasSelection: true,
    nodeId: node.id,
    partId: node.part,
    partDisplayName: partDisplay.label,
    partNameVariant: partDisplay.hasTitle ? 'body' : 'mono',
    isContainer,
    canRemove: !isRoot,
    isDataTable,
    isTemplateNode: located.ownerTable !== undefined,
    ownerTableId: located.ownerTable?.id ?? '',
    parentFree: parentPart?.config?.layout === 'free',
    freeBoxRows,
    hasProps: propRows.length > 0,
    emptyContent: propRows.length === 0 && fragmentParams.length === 0,
    emptyData: !hasData,
    emptyInteractions: events.length === 0 && addEventOptions.length === 0,
    addEventOptions,
    addEventDisabled:
      addEventOptions.length === 0 ||
      isProjectReadOnly({
        projectId: stores.project.projectId ?? '',
        projects: stores.project.projects ?? [],
        state
      }),
    dataRows: datasetRows(node.data ?? {}),
    hasFragmentParams: fragmentParams.length > 0,
    fragmentParams,
    showContext,
    contextValue: node.context ?? UNSET,
    contextOptions,
    hasAvailableAria: availableAriaOptions.length > 0,
    availableAriaOptions,
    ariaRows,
    styleAddOptions: STYLE_ADD_OPTIONS,
    styleRows,
    className: (node as { readonly className?: string }).className ?? ''
  }
}

export default defineDerive({
  reads: [
    'draft.page',
    'draft.selected',
    'project.state',
    'project.projectId',
    'project.projects',
    'ui.locale',
    'ui.addedEvents'
  ],
  compute: 'computeSelection'
})
