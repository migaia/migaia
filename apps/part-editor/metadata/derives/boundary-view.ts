/**
 * Inspector error boundary section projection: whether the selected node has a boundary, the text
 * each field shows, and the boundary the typed text writes when its field is left.
 */
import { defineDerive } from '@migaia/part-host'
import { formatResetOn, normalizeBoundary, parseResetOn } from '../helpers/draft-ops.ts'
import { locate } from '../helpers/tree.ts'
import type { IBoundaryDraft } from '../stores/ui.ts'
import type { IBoundarySpec, IPage, IState } from '../types.ts'

/**
 * Boundary fields the section edits as text. `resetOn` is a comma-separated list parsed into keys
 * and store bindings; the two fallback fields are plain text.
 */
const BOUNDARY_TEXT_FIELDS = ['fallback', 'fallbackText', 'resetOn'] as const

/** One boundary field edited as text. */
type IBoundaryTextField = (typeof BOUNDARY_TEXT_FIELDS)[number]

/** True when `field` names a boundary field the section edits. */
function isBoundaryTextField(field: string): field is IBoundaryTextField {
  // Bounded: BOUNDARY_TEXT_FIELDS is a 3-entry `as const` list.
  return (BOUNDARY_TEXT_FIELDS as readonly string[]).includes(field)
}

/** Saved text of `field` in `spec`, as the field shows it. */
function savedText(spec: IBoundarySpec | undefined, field: IBoundaryTextField): string {
  return field === 'resetOn' ? formatResetOn(spec?.resetOn) : (spec?.[field] ?? '')
}

/** `spec` with `field` set from the typed `text`; a reset list resolves `storeIds` bindings. */
function withTypedField(
  spec: IBoundarySpec | undefined,
  field: IBoundaryTextField,
  text: string,
  storeIds: ReadonlySet<string>
): IBoundarySpec {
  /** Value the typed text stands for. */
  const value = field === 'resetOn' ? parseResetOn(text, storeIds) : text
  return normalizeBoundary({ ...spec, [field]: value })
}

/** Error boundary section view model of the selected node. */
export function computeBoundaryView(stores: {
  readonly draft: { readonly page: IPage | undefined; readonly selected: string | undefined }
  readonly project: { readonly state: IState | undefined }
  readonly ui: { readonly boundaryDraft: IBoundaryDraft }
}) {
  const { page, selected } = stores.draft
  /** Selected node, if the page holds it. */
  const node = page && selected ? locate(page.root, selected)?.node : undefined
  /** Saved boundary of the node. */
  const spec = node?.boundary
  /** Text being typed, when it belongs to a field of this node. */
  const typed = stores.ui.boundaryDraft
  /** Field the typed text edits, if it is one of this node's. */
  const field =
    node !== undefined && typed.nodeId === node.id && isBoundaryTextField(typed.field)
      ? typed.field
      : undefined
  /** Store ids a reset list entry `store.field` binds to. */
  const storeIds = new Set(
    (stores.project.state?.units ?? []).filter((u) => u.kind === 'store').map((u) => u.id)
  )
  /** Boundary the typed text writes. */
  const draftBoundary =
    field === undefined ? spec : withTypedField(spec, field, typed.text, storeIds)
  return {
    hasNode: node !== undefined,
    nodeId: node?.id ?? '',
    enabled: spec !== undefined,
    toggledBoundary: spec === undefined ? {} : undefined,
    fallbackValue: field === 'fallback' ? typed.text : savedText(spec, 'fallback'),
    fallbackTextValue: field === 'fallbackText' ? typed.text : savedText(spec, 'fallbackText'),
    resetOnValue: field === 'resetOn' ? typed.text : savedText(spec, 'resetOn'),
    draftChanged: field !== undefined && savedText(draftBoundary, field) !== savedText(spec, field),
    draftBoundary
  }
}

export default defineDerive({
  reads: ['draft.page', 'draft.selected', 'project.state', 'ui.boundaryDraft'],
  compute: 'computeBoundaryView'
})
