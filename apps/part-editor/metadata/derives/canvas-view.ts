/**
 * Canvas chrome projection: the ruler ticks, the device frame for the chosen width, the selection
 * toolbar rows with why each action is disabled, the overlay node the preview toggle opens next,
 * and the selection breadcrumbs.
 */
import { defineDerive, isOverlayPart, normalizeUiLocale } from '@migaia/part-host'
import { buildPartLookup, getSiblingBounds, locate, lookupPart } from '@migaia/part-plugin-studio'
import { breadcrumbRows } from '../helpers/canvas-path.ts'
import { deviceFrame, rulerRows } from '../helpers/canvas-frame.ts'
import { toolRows } from '../helpers/canvas-tools.ts'
import { isProjectReadOnly } from '../helpers/project-access.ts'
import { studioMessages } from '../messages/studio.ts'
import type { IPage, IProjectSummary, IState } from '../types.ts'

/** True when the selected node of `page` is an overlay part in `state`. */
function selectsOverlay(page: IPage, selected: string, state: IState | undefined): boolean {
  /** Part of the selected node. */
  const part = locate(page.root, selected)?.node.part ?? ''
  return isOverlayPart(lookupPart(buildPartLookup(state?.units ?? []), part)?.config)
}

/** Canvas chrome view model. */
export function computeCanvasView(stores: {
  readonly draft: { readonly page: IPage | undefined; readonly selected: string | undefined }
  readonly project: {
    readonly projectId: string
    readonly projects: readonly IProjectSummary[]
    readonly state: IState | undefined
  }
  readonly ui: {
    readonly locale: 'en' | 'zh'
    readonly deviceWidth: string
    readonly overlayPreview: string
  }
}) {
  const { draft, project, ui } = stores
  const { page, selected } = draft
  /** Message catalog of the UI language. */
  const catalog = studioMessages[normalizeUiLocale(ui.locale)]
  /** True when a node below the page root is selected. */
  const hasToolbar = Boolean(page && selected && page.root.id !== selected)
  /** True when that node is an overlay previewed open. */
  const overlayOpen = hasToolbar && ui.overlayPreview === selected
  /** Sibling moves of the selected node. */
  const bounds = hasToolbar ? getSiblingBounds(page!, selected!) : undefined
  /** Selection path rows. */
  const breadcrumbs = breadcrumbRows(page?.root, selected)
  /** True when the opened project is read-only. */
  const readOnly = isProjectReadOnly(project)
  /** Toolbar buttons of the selected node. */
  const tools = toolRows(
    {
      readOnly,
      canMoveUp: bounds?.canMoveUp ?? false,
      canMoveDown: bounds?.canMoveDown ?? false,
      isOverlay: hasToolbar && selectsOverlay(page!, selected!, project.state),
      overlayOpen
    },
    catalog
  )
  return {
    rulers: rulerRows(),
    ...deviceFrame(ui.deviceWidth, page),
    readOnly,
    hasToolbar,
    tools,
    nodeActions: hasToolbar
      ? tools.filter((tool) => tool.disabled !== true).map((tool) => tool.action)
      : [],
    overlayNext: overlayOpen ? '' : (selected ?? ''),
    breadcrumbs,
    hasPath: breadcrumbs.length > 0,
    pageCrumb: page?.id ?? ''
  }
}

export default defineDerive({
  reads: [
    'draft.page',
    'draft.selected',
    'project.projectId',
    'project.projects',
    'project.state',
    'ui.locale',
    'ui.deviceWidth',
    'ui.overlayPreview'
  ],
  compute: 'computeCanvasView'
})
