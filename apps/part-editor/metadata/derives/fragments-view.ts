/**
 * Fragments projection: the fragments the project owns, by localized title for the left-rail list
 * with the open one marked current, and the open fragment's parameter rows with the root part props
 * it can still promote, for the fragment editor.
 */
import { defineDerive, normalizeUiLocale, resolvePartDisplayInfo } from '@migaia/part-host'
import { fragmentCandidates, projectFragment } from '../helpers/fragment-params.ts'
import { isProjectReadOnly } from '../helpers/project-access.ts'
import { studioMessages } from '../messages/studio.ts'
import type { IProjectSummary, IState, IStateFragment } from '../types.ts'

/** Localized title of a fragment, or its id. */
function fragmentLabel(fragment: IStateFragment, locale: 'en' | 'zh'): string {
  return resolvePartDisplayInfo(
    { id: fragment.id, config: { title: fragment.definition.title } },
    locale
  ).label
}

/** One listed fragment; `current` is `'true'` for the open one, as `aria-current` takes it. */
type IFragmentListItem = { readonly id: string; readonly label: string; readonly current: string }

/** Project fragments in scan order, labelled in `locale`, the one with `openId` current. */
function fragmentList(
  state: IState | undefined,
  locale: 'en' | 'zh',
  openId: string | undefined
): IFragmentListItem[] {
  /** Listed fragments. */
  const out: IFragmentListItem[] = []
  for (const fragment of state?.fragments ?? []) {
    // A library or plugin fragment belongs to its package: the project cannot edit or rename it.
    if (fragment.origin !== 'project') continue
    out.push({
      id: fragment.id,
      label: fragmentLabel(fragment, locale),
      current: String(fragment.id === openId)
    })
  }
  return out
}

/** Derived fragments view model. */
export function computeFragmentsView(stores: {
  readonly project: {
    readonly state: IState | undefined
    readonly projectId?: string
    readonly projects?: readonly IProjectSummary[]
  }
  readonly ui: { readonly locale?: 'en' | 'zh' }
  readonly fragment: { readonly id?: string }
}) {
  /** Active UI locale. */
  const locale = normalizeUiLocale(stores.ui.locale)
  /** Texts in that locale. */
  const t = studioMessages[locale]
  /** Scanned project state. */
  const state = stores.project.state
  /** Listed fragments. */
  const fragments = fragmentList(state, locale, stores.fragment.id)
  /** Fragment open in the editor. */
  const open = projectFragment(state, stores.fragment.id)
  /** Parameter rows of the open fragment, each with its remove button label. */
  const paramRows = Object.entries(open?.definition.props ?? {}).map(([name, type]) => ({
    name,
    type,
    removeLabel: t.fragmentParamRemove.replace('{name}', name)
  }))
  /** Root props the open fragment can still promote, as add select options. */
  const candidateOptions =
    open === undefined
      ? []
      : fragmentCandidates(state, open).map((c) => ({ value: c.name, label: c.name }))
  /** True when the opened project is read-only. */
  const readOnly = isProjectReadOnly({
    projectId: stores.project.projectId ?? '',
    projects: stores.project.projects ?? [],
    state
  })
  return {
    fragments,
    hasFragments: fragments.length > 0,
    open: open !== undefined,
    fragmentId: open?.id ?? '',
    label: open === undefined ? '' : fragmentLabel(open, locale),
    paramRows,
    hasParams: paramRows.length > 0,
    candidateOptions,
    addParamDisabled: readOnly || candidateOptions.length === 0
  }
}

export default defineDerive({
  reads: ['project.state', 'project.projectId', 'project.projects', 'ui.locale', 'fragment.id'],
  compute: 'computeFragmentsView'
})
