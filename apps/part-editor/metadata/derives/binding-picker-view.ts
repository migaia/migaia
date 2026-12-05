/**
 * Binding picker view: the typed sources the selected node can bind to, from the host's source
 * tree, as searchable groups of rows. In `prop` mode a row whose type cannot fill the prop is
 * disabled; in `rows` mode only list sources are offered, for the node's list template.
 */
import {
  defineDerive,
  listBindingSources,
  normalizeUiLocale,
  type IBindingSourceUnit,
  type IPropSpec
} from '@migaia/part-host'
import { collectProjectMaterials } from '../helpers/selection-rows.ts'
import { pickerGroups } from '../helpers/binding-picker.ts'
import { locate, lookupPart } from '../helpers/tree.ts'
import { studioMessages } from '../messages/studio.ts'
import type { IBindingPickerState } from '../stores/ui.ts'
import type { IPage, IState } from '../types.ts'

/** Prop type a `rows` picker fills: a list. */
const ROWS_SPEC: IPropSpec = 'array'

/** Declared type of prop `prop` of the selected node's part; undefined when it declares none. */
function propSpecOf(state: IState, page: IPage, nodeId: string, prop: string) {
  /** Selected node. */
  const node = locate(page.root, nodeId)?.node
  /** Registered part of the node. */
  const unit =
    node === undefined
      ? undefined
      : lookupPart(collectProjectMaterials(state).partLookup, node.part)
  return (unit?.config as { props?: Record<string, IPropSpec> } | undefined)?.props?.[prop]
}

/** Binding picker view model. */
export function computeBindingPickerView(stores: {
  readonly draft: { readonly page: IPage | undefined; readonly selected: string | undefined }
  readonly project: { readonly state: IState | undefined }
  readonly ui: { readonly locale: 'en' | 'zh'; readonly bindingPicker: IBindingPickerState }
}) {
  /** Picker state. */
  const picker = stores.ui.bindingPicker
  /** UI locale. */
  const locale = normalizeUiLocale(stores.ui.locale)
  /** Texts of the picker. */
  const text = studioMessages[locale]
  const { page, selected } = stores.draft
  /** Scanned project. */
  const state = stores.project.state
  /** Closed view. */
  const closed = {
    open: false,
    mode: picker.mode,
    isProp: picker.mode === 'prop',
    prop: picker.prop,
    search: picker.search,
    groups: [],
    empty: false
  }
  if (
    !picker.open ||
    picker.nodeId !== selected ||
    page === undefined ||
    state === undefined ||
    selected === undefined
  )
    return closed
  /** Typed source groups in scope of the node. */
  const groups = listBindingSources({
    units: state.units as readonly IBindingSourceUnit[],
    unitTypes: state.unitTypes ?? {},
    // The editor keeps its own loose node type; the scanned page has the host shape.
    page: page as unknown as Parameters<typeof listBindingSources>[0]['page'],
    nodeId: selected,
    accepts:
      picker.mode === 'rows' ? ROWS_SPEC : (propSpecOf(state, page, selected, picker.prop) ?? 'any')
  })
  /** Picker groups. */
  const shown = pickerGroups(
    groups ?? [],
    { mode: picker.mode, search: picker.search, why: text.bindingUnfit },
    locale
  )
  return {
    open: true,
    mode: picker.mode,
    isProp: picker.mode === 'prop',
    prop: picker.prop,
    search: picker.search,
    groups: shown,
    empty: shown.length === 0
  }
}

export default defineDerive({
  reads: ['draft.page', 'draft.selected', 'project.state', 'ui.locale', 'ui.bindingPicker'],
  compute: 'computeBindingPickerView'
})
