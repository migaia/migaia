/**
 * Changes the page settings panel sends in metadata form, which metadata cannot shape into page
 * writes itself: the typed route, a picked unit, a store added or removed, and a page text.
 * `normalizePageSettingsChange` turns them into the write requests `apply-page-settings` runs.
 */
import { defineHelper } from '@migaia/part-host'
import { pageFieldChange, routeCommit, type IPageSettingsChange } from '@migaia/part-plugin-studio'
import type { ILayoutParamDraft, IPageRouteDraft } from '../stores/ui.ts'
import { layoutParamChange } from './layout-params.ts'
import type { IPage } from '../types.ts'

/** Page text write; `draft` marks the panel's typed text committed once written. */
type IPageTextChange = Extract<IPageSettingsChange, { readonly op: 'text' }> & {
  readonly draft?: boolean
}

/** Page settings changes carried in metadata form. */
export type IPageSettingsInput =
  | IPageTextChange
  | Exclude<IPageSettingsChange, { readonly op: 'text' }>
  | {
      /** Commits the typed route; a blank or unchanged route writes nothing. */
      readonly op: 'route'
      readonly text: string
    }
  | {
      /** Sets page field `field` to a picked unit id; the none choice deletes it. */
      readonly op: 'pick'
      readonly field: string
      readonly value: string
    }
  | {
      /** Sets layout prop `name` (declared type `type`) to typed `value`; blank removes it. */
      readonly op: 'layout-param'
      readonly name: string
      readonly type: string
      readonly value: string
    }
  | {
      /** Adds store `id` to the page-level stores. */
      readonly op: 'store-add'
      readonly id: string
    }
  | {
      /** Removes store `id` from the page-level stores; removing the last clears the layer. */
      readonly op: 'store-remove'
      readonly id: string
    }

/** Store ids of the page root's `stores` layer. */
export function pageStoreIds(page: IPage): readonly string[] {
  /** Raw stores layer of the root node. */
  const stores = (page.root as { readonly stores?: unknown }).stores
  return Array.isArray(stores) ? stores.filter((id): id is string => typeof id === 'string') : []
}

/** Stores layer after removing `id`: null once no store is left. */
function storesWithout(page: IPage, id: string): readonly string[] | null {
  /** Stores other than `id`. */
  const rest = pageStoreIds(page).filter((store) => store !== id)
  return rest.length > 0 ? rest : null
}

/**
 * Write request of `change` on `page`, undefined when it writes nothing; a write request comes back
 * unchanged.
 */
export function normalizePageSettingsChange(
  change: IPageSettingsInput,
  page: IPage
): IPageSettingsChange | undefined {
  if (change.op === 'route') {
    /** Committed route of the page. */
    const route = (page as { readonly route?: unknown }).route
    return routeCommit(change.text, typeof route === 'string' ? route : '')
  }
  if (change.op === 'pick') return pageFieldChange(change.field, change.value)
  if (change.op === 'layout-param')
    return layoutParamChange(page, change.name, change.type, change.value)
  if (change.op === 'store-add') {
    return change.id === ''
      ? undefined
      : { op: 'stores', value: [...pageStoreIds(page), change.id] }
  }
  if (change.op === 'store-remove') return { op: 'stores', value: storesWithout(page, change.id) }
  return change
}

/**
 * Route draft after `written` was written: empty after a route write, so a later undo that brings
 * back the route the draft was typed over shows that route, not the stale typed text; unchanged
 * after any other write.
 */
export function routeDraftAfterWrite(
  draft: IPageRouteDraft,
  written: IPageSettingsChange
): IPageRouteDraft {
  if (written.op !== 'field' || written.field !== 'route') return draft
  return { pageId: '', base: '', text: '' }
}

/** Layout prop draft after `written`: cleared by a write of the layout props, else kept. */
export function layoutDraftAfterWrite(
  draft: ILayoutParamDraft,
  written: IPageSettingsChange
): ILayoutParamDraft {
  return written.op === 'field' && written.field === 'layoutProps'
    ? { pageId: '', name: '', base: '', text: '' }
    : draft
}

export default defineHelper({})
