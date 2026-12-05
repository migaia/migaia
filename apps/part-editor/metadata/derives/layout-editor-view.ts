/**
 * Inspector layout editor projection: the selected node's layout at the active device width, its
 * breakpoint badge and visibility toggle, whether it holds children (and so takes flex controls),
 * and its buttons and selects; plus the read-only lock.
 */
import { defineDerive, normalizeUiLocale } from '@migaia/part-host'
import { extractThemeSpacingTokens, readNodeLayoutView } from '../helpers/e4-ops.ts'
import { layoutButtons } from '../helpers/layout-choices.ts'
import { layoutSelects } from '../helpers/layout-selects.ts'
import { holdsOnlySlots } from '../helpers/layout-page.ts'
import { isProjectReadOnly } from '../helpers/project-access.ts'
import { buildPartLookup, locate, lookupPart } from '../helpers/tree.ts'
import { studioMessages } from '../messages/studio.ts'
import type { IPage, IProjectSummary, IState } from '../types.ts'

/** Message key of the badge of each device width. */
const BREAKPOINT_LABELS = {
  desktop: 'bpLabelDesktop',
  tablet: 'bpLabelTablet',
  mobile: 'bpLabelMobile'
} as const

/** Layout editor view model. */
export function computeLayoutEditorView(stores: {
  readonly draft: { readonly page: IPage | undefined; readonly selected: string | undefined }
  readonly project: {
    readonly projectId: string
    readonly projects: readonly IProjectSummary[]
    readonly state: IState | undefined
  }
  readonly ui: {
    readonly deviceWidth: 'desktop' | 'tablet' | 'mobile'
    readonly locale: 'en' | 'zh'
  }
}) {
  /** Read-only lock of the opened project. */
  const readOnly = isProjectReadOnly(stores.project)
  /** Catalog of the UI language. */
  const catalog = studioMessages[normalizeUiLocale(stores.ui.locale)]
  /** Active device width. */
  const deviceWidth = stores.ui.deviceWidth ?? 'desktop'
  const { page, selected } = stores.draft
  /** Scanned project state. */
  const state = stores.project.state
  /** Selected node. */
  const node = page && state && selected ? locate(page.root, selected)?.node : undefined
  /** Layout the node holds at the device width. */
  const view = readNodeLayoutView(node ?? { id: '', part: '' }, deviceWidth)
  /** True when the node's part holds children of its own. */
  const isContainer =
    node !== undefined &&
    lookupPart(buildPartLookup(state!.units), node.part)?.config?.container === true &&
    !holdsOnlySlots(node)
  return {
    visible: node !== undefined,
    readOnly,
    breakpointLabel: catalog[BREAKPOINT_LABELS[deviceWidth] ?? 'bpLabelDesktop'],
    hidden: view.hidden,
    nextHidden: !view.hidden,
    hiddenVariant: view.hidden ? 'destructive' : 'outline',
    hiddenLabel: view.hidden ? catalog.responsiveHiddenOn : catalog.responsiveHideAtBp,
    isContainer,
    showHint: !isContainer,
    directions: layoutButtons('direction', view.direction, catalog),
    aligns: layoutButtons('align', view.align, catalog),
    ...layoutSelects(view, extractThemeSpacingTokens(state?.units), catalog)
  }
}

export default defineDerive({
  reads: [
    'draft.page',
    'draft.selected',
    'project.projectId',
    'project.projects',
    'project.state',
    'ui.deviceWidth',
    'ui.locale'
  ],
  compute: 'computeLayoutEditorView'
})
