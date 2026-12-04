/** Content section fragment parameter fields of the selected fragment instance. */
import { defineDerive, normalizeUiLocale } from '@migaia/part-host'
import { instanceParamRows } from '@migaia/part-plugin-studio'
import { fragmentParamFields } from '../helpers/fragment-param-fields.ts'
import { locate } from '../helpers/tree.ts'
import { studioMessages } from '../messages/studio.ts'
import type { IPage, IState } from '../types.ts'

/** Field rows of the selected node's fragment parameters, empty when it is no fragment instance. */
export function computeFragmentParamView(stores: {
  readonly draft: { readonly page: IPage | undefined; readonly selected: string | undefined }
  readonly project: { readonly state: IState | undefined }
  readonly ui: {
    readonly locale: 'en' | 'zh'
    readonly fragmentParamDrafts: Readonly<Record<string, string>>
  }
}) {
  const { page, selected } = stores.draft
  const state = stores.project.state
  /** Selected node, if the page holds it. */
  const node = page && selected ? locate(page.root, selected)?.node : undefined
  if (!state || !node || node.fragment === undefined) return { fragmentParams: [] }
  /** Fragment the node instantiates. */
  const fragment = state.fragments?.find((f) => f.id === node.fragment)
  /** Localized studio messages. */
  const catalog = studioMessages[normalizeUiLocale(stores.ui.locale)]
  /** Saved parameter values of the instance. */
  const rows = instanceParamRows(
    fragment?.definition.props,
    node.props,
    state.units.filter((unit) => unit.kind === 'messages')
  )
  return {
    fragmentParams: fragmentParamFields(node.id, rows, stores.ui.fragmentParamDrafts, {
      zh: catalog.fragmentNameZh,
      en: catalog.fragmentNameEn
    })
  }
}

export default defineDerive({
  reads: ['draft.page', 'draft.selected', 'project.state', 'ui.locale', 'ui.fragmentParamDrafts'],
  compute: 'computeFragmentParamView'
})
