/**
 * Add-page form rules shared by the effects that open, edit and submit it: the first free default
 * page id, the kebab-case id the server accepts, and the route that follows the id until edited.
 */
import { defineHelper } from '@migaia/part-host'
import type { IAddPageDraft } from '../stores/ui.ts'

/** Page ids the server accepts on `POST /__part/page`: kebab case starting with a letter. */
export const PAGE_ID_PATTERN = /^[a-z][a-z0-9-]*$/

/** Fields of the add-page form a typed value may change. */
export const AddPageField = { pageId: 'pageId', route: 'route', title: 'title' } as const

export type AddPageField = keyof typeof AddPageField

/** First `page-<n>` id, from one past the page count, that no page already uses. */
export function nextPageId(pageIds: readonly string[]): string {
  /** Ids already used, for constant-time collision checks. */
  const used = new Set(pageIds)
  /** Candidate number; at most `pageIds.length` collisions are skipped. */
  let index = pageIds.length + 1
  while (used.has(`page-${index}`)) index += 1
  return `page-${index}`
}

/** Route `/<id>` of a page id, or empty for an empty id. */
export function routeOf(pageId: string): string {
  /** Id without surrounding spaces. */
  const clean = pageId.trim()
  return clean === '' ? '' : `/${clean}`
}

/**
 * Draft with `field` set to `value`. A new page id also moves the route while the route is still
 * empty or the one the previous id gave. Any edit clears the error about the previous values.
 */
export function editedDraft(
  draft: IAddPageDraft,
  field: AddPageField,
  value: string
): IAddPageDraft {
  if (field !== 'pageId') return { ...draft, [field]: value, error: '' }
  /** True while the route was never edited away from the id's route. */
  const follows = draft.route === '' || draft.route === routeOf(draft.pageId)
  return { ...draft, pageId: value, route: follows ? routeOf(value) : draft.route, error: '' }
}

/** Route sent for the page: the typed one, else the id's, always with a leading slash. */
export function submittedRoute(draft: IAddPageDraft, pageId: string): string {
  /** Typed route without surrounding spaces. */
  const typed = draft.route.trim() || `/${pageId}`
  return typed.startsWith('/') ? typed : `/${typed}`
}

export default defineHelper({})
