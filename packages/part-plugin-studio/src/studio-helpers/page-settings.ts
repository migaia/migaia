/**
 * Pure helpers of the page settings panel: route parameters read from the route, the page metadata
 * view without its tree, and the write requests one control change produces.
 */

/**
 * Select value of the "none" choice. A select item cannot carry an empty value, so this token
 * stands for "field not set" and is turned into a delete before anything is written.
 */
export const PAGE_SETTINGS_NONE = '__none__'

/** Page texts written as messages through `set-i18n-text` with a page target. */
export const PageTextName = {
  title: 'title',
  description: 'description'
} as const

/** Page text name (`title` or `description`). */
export type PageTextName = keyof typeof PageTextName

/**
 * One write request from the page settings panel:
 *
 * - `field`: one top-level page field through `set-page`; `value: null` deletes it;
 * - `text`: the page title or description as a message through `set-i18n-text`;
 * - `stores`: the page-level stores, the root node's `stores` layer, through `set-layer`.
 */
export type IPageSettingsChange =
  | { readonly op: 'field'; readonly field: string; readonly value: unknown }
  | { readonly op: 'text'; readonly name: PageTextName; readonly zh: string; readonly en: string }
  | { readonly op: 'stores'; readonly value: readonly string[] | null }

/**
 * Names of the `:name` segments of a route, in order. An optional marker (`?`) is not part of the
 * name. Linear in the route length.
 */
export function routeParams(route: string): string[] {
  /** Parameter names found so far. */
  const names: string[] = []
  for (const segment of route.split('/')) {
    if (!segment.startsWith(':')) continue
    /** Name without the leading colon and the optional marker. */
    const name = segment.endsWith('?') ? segment.slice(1, -1) : segment.slice(1)
    if (name.length > 0) names.push(name)
  }
  return names
}

/** Page metadata as formatted JSON without the tree; text stays as `$t` references. */
export function pageMetadataJson(page: Readonly<Record<string, unknown>> | undefined): string {
  if (page === undefined) return ''
  /** Page fields other than `root`. */
  const { root: _root, ...rest } = page
  return JSON.stringify(rest, null, 2)
}

/**
 * Write request for one page field from a control value. The "none" choice and an empty value
 * delete the field, so every field can be cleared.
 */
export function pageFieldChange(field: string, raw: string): IPageSettingsChange {
  /** Value without surrounding blanks. */
  const value = raw.trim()
  return {
    op: 'field',
    field,
    value: value.length === 0 || value === PAGE_SETTINGS_NONE ? null : value
  }
}

/**
 * Write request for the route input on commit: `undefined` when the route did not change or the
 * input is blank, since a page always keeps a route.
 */
export function routeCommit(raw: string, current: string): IPageSettingsChange | undefined {
  /** Route without surrounding blanks. */
  const next = raw.trim()
  return next.length === 0 || next === current ? undefined : pageFieldChange('route', next)
}
