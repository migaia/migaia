/**
 * Selection depth projection for the inspector accessibility controls: the bilingual `aria-label`
 * values and the read-only implicit ARIA role of the selected node.
 */
import { defineDerive } from '@migaia/part-host'
import { resolveDerivedAriaRole, resolveI18nField } from '../helpers/e4-ops.ts'
import { buildPartLookup, locate, lookupPart } from '../helpers/tree.ts'
import type { IPage, IState } from '../types.ts'

/** Accessibility fields of no node. */
const EMPTY_DEPTH = { ariaLabelZh: '', ariaLabelEn: '', ariaLabelKey: '', derivedRole: '' } as const

/** Projects the accessibility inspector state of the active node. */
export function computeSelectionDepth(stores: {
  readonly draft: { readonly page: IPage | undefined; readonly selected: string | undefined }
  readonly project: { readonly state: IState | undefined }
}) {
  const { page, selected } = stores.draft
  const state = stores.project.state
  if (!page || !state || !selected) {
    return EMPTY_DEPTH
  }

  const located = locate(page.root, selected)
  if (!located) {
    return EMPTY_DEPTH
  }

  const node = located.node
  const partLookup = buildPartLookup(state.units)
  const partUnit = lookupPart(partLookup, node.part)
  const partConfig = partUnit?.config
  const ariaLabel = resolveI18nField(state.units, node.aria?.label)

  return {
    ariaLabelZh: ariaLabel.zh,
    ariaLabelEn: ariaLabel.en,
    ariaLabelKey: ariaLabel.refKey,
    derivedRole: resolveDerivedAriaRole(partConfig, node)
  }
}

export default defineDerive({
  reads: ['draft.page', 'draft.selected', 'project.state'],
  compute: 'computeSelectionDepth'
})
