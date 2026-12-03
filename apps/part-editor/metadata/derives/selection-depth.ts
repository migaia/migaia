/**
 * Selection depth projection for E4 Phase 1 inspector controls: computes theme spacing tokens,
 * active-breakpoint layout view, capability-derived interaction states, bilingual `aria-label`
 * values, and read-only implicit ARIA role for the selected node.
 */
import { defineDerive, type INodeStateSpec, type NodeStateName } from '@migaia/part-host'
import {
  extractThemeSpacingTokens,
  readNodeLayoutView,
  resolveDerivedAriaRole,
  resolveI18nField,
  resolveSupportedStates,
  type ILayoutView,
  type ISpacingTokenOption
} from '../helpers/e4-ops.ts'
import { holdsOnlySlots } from '../helpers/layout-page.ts'
import { buildPartLookup, locate, lookupPart } from '../helpers/tree.ts'
import type { IPage, IState } from '../types.ts'

/** Empty layout view returned when no node is selected. */
const EMPTY_LAYOUT: ILayoutView = {
  display: 'flex',
  direction: 'column',
  wrap: 'nowrap',
  gap: '',
  align: '',
  justify: '',
  columns: '',
  colSpan: '',
  rowSpan: '',
  padding: '',
  margin: '',
  hidden: false
}

/** Projects layout, responsive, state, and accessibility inspector state for the active node. */
export function computeSelectionDepth(stores: {
  readonly draft: { readonly page: IPage | undefined; readonly selected: string | undefined }
  readonly project: { readonly state: IState | undefined }
  readonly ui: { readonly deviceWidth: 'desktop' | 'tablet' | 'mobile' }
}) {
  const { page, selected } = stores.draft
  const state = stores.project.state
  const deviceWidth = stores.ui.deviceWidth ?? 'desktop'
  const spacingTokens: readonly ISpacingTokenOption[] = extractThemeSpacingTokens(state?.units)
  if (!page || !state || !selected) {
    return {
      spacingTokens,
      layoutView: EMPTY_LAYOUT,
      isContainer: false,
      supportedStates: [] as readonly NodeStateName[],
      nodeStates: {} as Partial<Readonly<Record<NodeStateName, INodeStateSpec>>>,
      ariaLabelZh: '',
      ariaLabelEn: '',
      ariaLabelKey: '',
      derivedRole: ''
    }
  }

  const located = locate(page.root, selected)
  if (!located) {
    return {
      spacingTokens,
      layoutView: EMPTY_LAYOUT,
      isContainer: false,
      supportedStates: [] as readonly NodeStateName[],
      nodeStates: {} as Partial<Readonly<Record<NodeStateName, INodeStateSpec>>>,
      ariaLabelZh: '',
      ariaLabelEn: '',
      ariaLabelKey: '',
      derivedRole: ''
    }
  }

  const node = located.node
  const partLookup = buildPartLookup(state.units)
  const partUnit = lookupPart(partLookup, node.part)
  const partConfig = partUnit?.config
  const ariaLabel = resolveI18nField(state.units, node.aria?.label)

  return {
    spacingTokens,
    layoutView: readNodeLayoutView(node, deviceWidth),
    isContainer: partConfig?.container === true && !holdsOnlySlots(node),
    supportedStates: resolveSupportedStates(partConfig),
    nodeStates: (node.states ?? {}) as Partial<Readonly<Record<NodeStateName, INodeStateSpec>>>,
    ariaLabelZh: ariaLabel.zh,
    ariaLabelEn: ariaLabel.en,
    ariaLabelKey: ariaLabel.refKey,
    derivedRole: resolveDerivedAriaRole(partConfig, node)
  }
}

export default defineDerive({
  reads: ['draft.page', 'draft.selected', 'project.state', 'ui.deviceWidth'],
  compute: 'computeSelectionDepth'
})
