/**
 * Step lists of an event chain as the inspector shows them: the key that scopes drags and the
 * palette to one list, whether its palette is open, the palette value the add button writes, and
 * the palette entries (every step catalog type, in catalog order) while it is open.
 */
import { defineHelper, STEP_CATALOG, type IStepType } from '@migaia/part-host'
import { stepListKey } from '@migaia/part-plugin-studio'
import type { IStepPath } from './step-path.ts'

/** What the step lists of one chain share. */
export type IStepListContext = {
  readonly event: string
  readonly locale: 'en' | 'zh'
  /** List key whose palette is open, if any. */
  readonly palette: string | null
}

/** Palette entries adding to the list at `listPath`. */
function paletteEntries(listPath: IStepPath, ctx: IStepListContext) {
  // Bounded: STEP_CATALOG is a fixed catalog of the step types part-host defines.
  return (Object.keys(STEP_CATALOG) as IStepType[]).map((type) => ({
    key: type,
    type,
    title: STEP_CATALOG[type].title[ctx.locale],
    description: STEP_CATALOG[type].description[ctx.locale],
    event: ctx.event,
    path: listPath
  }))
}

/** View of the list at `listPath`: its key, its palette state and entries. */
export function stepListView(listPath: IStepPath, ctx: IStepListContext) {
  /** Key of the list. */
  const listKey = stepListKey(ctx.event, listPath)
  /** True while the list's palette is open. */
  const open = ctx.palette === listKey
  return {
    listKey,
    listPath,
    open,
    paletteNext: open ? null : listKey,
    palette: open ? paletteEntries(listPath, ctx) : []
  }
}

export default defineHelper({})
