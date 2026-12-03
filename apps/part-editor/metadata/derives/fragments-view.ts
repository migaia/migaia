/**
 * Fragments projection: the fragments the project owns, by localized title for the left-rail list,
 * and the open fragment's parameters with the root part props it can still promote, for the
 * fragment editor.
 */
import { defineDerive, normalizeUiLocale, resolvePartDisplayInfo } from '@migaia/part-host'
import { fragmentParamCandidates, type IFragmentParam } from '@migaia/part-plugin-studio'
import { buildPartLookup, lookupPart } from '../helpers/tree.ts'
import type { IState, IStateFragment } from '../types.ts'

/** Localized title of a fragment, or its id. */
function fragmentLabel(fragment: IStateFragment, locale: 'en' | 'zh'): string {
  return resolvePartDisplayInfo(
    { id: fragment.id, config: { title: fragment.definition.title } },
    locale
  ).label
}

/** Derived fragments view model. */
export function computeFragmentsView(stores: {
  readonly project: { readonly state: IState | undefined }
  readonly ui: { readonly locale?: 'en' | 'zh' }
  readonly fragment: { readonly id?: string }
}) {
  /** Active UI locale. */
  const locale = normalizeUiLocale(stores.ui.locale)
  /** Scanned fragments. */
  const all = stores.project.state?.fragments ?? []
  /** Listed fragments. */
  const fragments: { readonly id: string; readonly label: string }[] = []
  /** Fragment open in the editor. */
  let open: IStateFragment | undefined
  for (const fragment of all) {
    // A library or plugin fragment belongs to its package: the project cannot edit or rename it.
    if (fragment.origin !== 'project') continue
    fragments.push({ id: fragment.id, label: fragmentLabel(fragment, locale) })
    if (fragment.id === stores.fragment.id) open = fragment
  }
  if (open === undefined)
    return { fragments, open: false, fragmentId: '', label: '', params: [], candidates: [] }
  /** Root node of the open fragment. */
  const root = open.definition.root
  /** Part of the root, from the scanned part units. */
  const rootPart =
    root?.part === undefined
      ? undefined
      : lookupPart(buildPartLookup(stores.project.state?.units ?? []), root.part)
  /** Declared parameters, in declaration order. */
  const params: IFragmentParam[] = []
  for (const [name, type] of Object.entries(open.definition.props ?? {}))
    params.push({ name, type })
  return {
    fragments,
    open: true,
    fragmentId: open.id,
    label: fragmentLabel(open, locale),
    params,
    candidates: fragmentParamCandidates(
      (rootPart?.config as { readonly props?: Readonly<Record<string, unknown>> } | undefined)
        ?.props,
      root?.props,
      open.definition.props
    )
  }
}

export default defineDerive({
  reads: ['project.state', 'ui.locale', 'fragment.id'],
  compute: 'computeFragmentsView'
})
