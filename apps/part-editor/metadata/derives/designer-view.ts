/**
 * Layout designer view: the saved custom layouts for the left rail list, and, while the designer is
 * open, the regions, grid settings, spacing steps, saved source and page choices of the layout tree
 * in the draft.
 */
import { defineDerive, normalizeUiLocale } from '@migaia/part-host'
import {
  designerGrid,
  designerRegions,
  extractThemeSpacingTokens,
  type ILayoutDesignerRegion,
  type ILayoutGapStep,
  type ILayoutPageRef
} from '@migaia/part-plugin-studio'
import { isLayoutPage } from '../helpers/layout-page.ts'
import { resolvePageTitle } from '../helpers/page-title.ts'
import type { IDesignerState } from '../stores/designer.ts'
import type { IPage, ISelectOption, IState, IUnit } from '../types.ts'

/** One saved layout in the left rail list. */
type ILayoutListItem = { readonly id: string; readonly label: string }

/** Localized title of a layout unit, falling back to its id. */
function layoutTitle(unit: IUnit, locale: 'en' | 'zh'): string {
  /** Unit title as written (`{ zh, en }`). */
  const title = (unit.config as { readonly title?: Readonly<Record<string, unknown>> } | undefined)
    ?.title
  /** Title in the active locale. */
  const text = title?.[locale]
  return typeof text === 'string' && text.trim() !== '' ? text : unit.id
}

/** Saved layouts that hold a tree, labelled in the active locale. */
function layoutList(state: IState | undefined, locale: 'en' | 'zh'): ILayoutListItem[] {
  return (state?.units ?? [])
    .filter((unit) => unit.kind === 'layout' && (unit.config as { root?: unknown })?.root)
    .map((unit) => ({ id: unit.id, label: layoutTitle(unit, locale) }))
}

/** Theme spacing steps the gap snaps to, in px. */
function gapSteps(state: IState | undefined): ILayoutGapStep[] {
  return extractThemeSpacingTokens(state?.units).map((option) => ({
    token: option.token,
    px: Number.parseFloat(option.px)
  }))
}

/** Pages offered by the apply-to-page select, labelled by their localized titles. */
function pageOptions(state: IState | undefined, locale: 'en' | 'zh'): ISelectOption[] {
  /** Units used to resolve `{ $t }` titles. */
  const units = state?.units ?? []
  return (state?.pages ?? []).map((page) => ({
    value: page.id,
    label: resolvePageTitle((page as { readonly title?: unknown }).title, page.id, units, locale)
  }))
}

/** Derived layout designer view model. */
export function computeDesignerView(stores: {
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
}) {
  const { designer, draft, project, ui } = stores
  /** Active UI locale. */
  const locale = normalizeUiLocale(ui.locale)
  /** Theme spacing steps. */
  const steps = gapSteps(project.state)
  /** Layout tree in the draft, while the designer edits one. */
  const tree = designer.open && isLayoutPage(draft.page) ? draft.page : undefined
  /** Pages as the designer needs them. */
  const pages = (project.state?.pages ?? []) as readonly ILayoutPageRef[]
  /** Regions of the layout tree. */
  const regions: readonly ILayoutDesignerRegion[] =
    tree === undefined
      ? []
      : designerRegions(tree.root, {
          units: project.state?.units,
          locale,
          deviceWidth: ui.deviceWidth,
          layoutId: designer.layoutId,
          pages
        })
  /** Grid settings of the layout tree. */
  const grid =
    tree === undefined ? { columns: 12, gapPx: 0, rowHeightPx: 80 } : designerGrid(tree.root, steps)
  /** Saved layout id, `undefined` until the layout is saved. */
  const layoutId = designer.layoutId === '' ? undefined : designer.layoutId
  return {
    open: tree !== undefined,
    layoutId,
    nameZh: designer.nameZh,
    nameEn: designer.nameEn,
    columns: grid.columns,
    gapPx: grid.gapPx,
    rowHeightPx: grid.rowHeightPx,
    gapSteps: steps,
    regions,
    selected: draft.selected ?? '',
    code: layoutId === undefined ? '' : project.codeData.code,
    codePath: layoutId === undefined ? '' : (project.codeData.path ?? ''),
    pages: pageOptions(project.state, locale),
    appliedPageId:
      layoutId === undefined ? '' : (pages.find((page) => page.layout === layoutId)?.id ?? ''),
    layouts: layoutList(project.state, locale)
  }
}

export default defineDerive({
  reads: [
    'designer.open',
    'designer.layoutId',
    'designer.nameZh',
    'designer.nameEn',
    'draft.page',
    'draft.selected',
    'project.state',
    'project.codeData',
    'ui.locale',
    'ui.deviceWidth'
  ],
  compute: 'computeDesignerView'
})
