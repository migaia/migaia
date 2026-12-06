/**
 * Layout designer view: the saved custom layouts for the left rail list, and, while the designer is
 * open, the board regions, the grid and name fields, the region inspector of the selected region,
 * the saved source with the page it is applied to, and the removal confirmation. Closed, the shell
 * and its side column are `contents`, so the node inspector inside them renders in place.
 */
import { defineDerive, normalizeUiLocale } from '@migaia/part-host'
import { designerGrid, designerRegions, type ILayoutPageRef } from '@migaia/part-plugin-studio'
import { planDesignerCommit, type IDesignerCommitInput } from '../helpers/designer-commit.ts'
import { fieldRows } from '../helpers/designer-fields.ts'
import { regionTiles, removalTitle } from '../helpers/designer-inspector.ts'
import { inspectorView } from '../helpers/designer-region-view.ts'
import { gapSteps, layoutList, NO_PAGE, pageOptions } from '../helpers/designer-sources.ts'
import { commitStep, withCommits } from '../helpers/designer-steps.ts'
import { isLayoutPage } from '../helpers/layout-page.ts'
import { studioMessages } from '../messages/studio.ts'
import type { IDesignerState } from '../stores/designer.ts'
import type { IPage, IState } from '../types.ts'

/** Classes of the open designer shell: a panel over the editor below its top bar. */
const SHELL_OPEN =
  'fixed inset-x-3 bottom-3 top-14 z-40 flex min-h-0 flex-row gap-3 rounded-xl border border-border bg-background p-3 shadow-2xl'

/** Classes of the open designer's side column holding the region and node inspectors. */
const ASIDE_OPEN = 'flex w-[340px] shrink-0 flex-col gap-3 overflow-y-auto'

/** Test id of the open designer shell. */
const SHELL_TEST_ID = 'layout-designer'

/** Classes of the closed shell and side column: no box, so their children render in place. */
const CLOSED = 'contents'

/** Stores the designer view reads. */
type IDesignerStores = {
  readonly designer: IDesignerState
  readonly draft: { readonly page: IPage | undefined; readonly selected: string | undefined }
  readonly project: {
    readonly state: IState | undefined
    readonly codeData: { readonly code: string; readonly path?: string }
  }
  readonly ui: {
    readonly locale: 'en' | 'zh'
    readonly deviceWidth: 'desktop' | 'tablet' | 'mobile'
  }
}

/** Regions of the layout tree in the draft, while the designer edits one. */
function treeRegions(stores: IDesignerStores, tree: IPage | undefined, locale: 'en' | 'zh') {
  if (tree === undefined) return []
  return designerRegions(tree.root, {
    units: stores.project.state?.units,
    locale,
    deviceWidth: stores.ui.deviceWidth,
    layoutId: stores.designer.layoutId,
    pages: (stores.project.state?.pages ?? []) as readonly ILayoutPageRef[]
  })
}

/** Derived layout designer view model. */
export function computeDesignerView(stores: IDesignerStores) {
  const { designer, draft, project } = stores
  /** Active UI locale. */
  const locale = normalizeUiLocale(stores.ui.locale)
  /** Designer texts in that locale. */
  const catalog = studioMessages[locale]
  /** Theme spacing steps. */
  const steps = gapSteps(project.state)
  /** Layout tree in the draft, while the designer edits one. */
  const tree = designer.open && isLayoutPage(draft.page) ? draft.page : undefined
  /** Regions of the layout tree with their board labels. */
  const regions = regionTiles(catalog, treeRegions(stores, tree, locale))
  /** Grid settings of the layout tree. */
  const grid =
    tree === undefined ? { columns: 12, gapPx: 0, rowHeightPx: 80 } : designerGrid(tree.root, steps)
  /** Saved layout id; empty until the layout is saved. */
  const layoutId = designer.layoutId
  /** What a commit reads: the designer as shown, with the removal waiting for confirmation. */
  const input: IDesignerCommitInput = {
    ...grid,
    gapSteps: steps,
    regions,
    selected: draft.selected ?? '',
    names: { zh: designer.nameZh, en: designer.nameEn },
    removal: designer.removal
  }
  /** Confirmed removal, moving the page content to a remaining region. */
  const confirmed = commitStep(planDesignerCommit(input, 'confirm', ''))
  /** Saved layouts for the left rail list, the open one current. */
  const layouts = layoutList(project.state, locale, layoutId)
  /** Page using the saved layout. */
  const applied = (project.state?.pages ?? []).find(
    (page) => layoutId !== '' && (page as ILayoutPageRef).layout === layoutId
  )
  /**
   * Whether the loaded source is this layout's own file. A save names the layout before its file is
   * fetched, so until then the loaded source still belongs to the page or to another layout.
   */
  const ownSource =
    layoutId !== '' && (project.codeData.path ?? '').startsWith(`layouts/${layoutId}.`)
  return {
    open: tree !== undefined,
    shellClass: tree === undefined ? CLOSED : SHELL_OPEN,
    shellTestId: tree === undefined ? undefined : SHELL_TEST_ID,
    shellLabel: tree === undefined ? '' : catalog.designerTitle,
    asideClass: tree === undefined ? CLOSED : ASIDE_OPEN,
    nameZh: designer.nameZh,
    nameEn: designer.nameEn,
    ...grid,
    gapSteps: steps,
    regions,
    selected: draft.selected ?? '',
    fieldRows: withCommits(
      fieldRows(
        {
          nameZh: designer.nameZh,
          nameEn: designer.nameEn,
          columns: String(grid.columns),
          count: String(regions.length),
          gap: String(grid.gapPx)
        },
        catalog,
        designer.fields
      ),
      input,
      designer.fields
    ),
    ...inspectorView(
      catalog,
      designer.fields,
      regions.find((region) => region.id === draft.selected),
      input
    ),
    hasLayout: layoutId !== '',
    code: ownSource ? project.codeData.code : '',
    codePath: ownSource ? (project.codeData.path ?? '') : '',
    noPageValue: NO_PAGE,
    pageOptions: pageOptions(project.state, locale, catalog.layoutApplyNone),
    applyValue: applied?.id ?? NO_PAGE,
    removalOpen: designer.removal !== null,
    removalTitle: removalTitle(catalog, designer.removal),
    confirmAction: confirmed.commitAction,
    layouts,
    hasLayouts: layouts.length > 0
  }
}

export default defineDerive({
  reads: [
    'designer.open',
    'designer.layoutId',
    'designer.nameZh',
    'designer.nameEn',
    'designer.fields',
    'designer.removal',
    'draft.page',
    'draft.selected',
    'project.state',
    'project.codeData',
    'ui.locale',
    'ui.deviceWidth'
  ],
  compute: 'computeDesignerView'
})
