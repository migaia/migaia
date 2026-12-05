/**
 * Selection depth projection for the inspector accessibility controls: one aria-label row of the
 * selected node with the bilingual text its inputs show, and the read-only implicit ARIA role.
 */
import { defineDerive, normalizeUiLocale } from '@migaia/part-host'
import { resolveDerivedAriaRole, resolveI18nField } from '../helpers/e4-ops.ts'
import { draftTextValues } from '../helpers/text-draft.ts'
import { buildPartLookup, locate, lookupPart } from '../helpers/tree.ts'
import { studioMessages } from '../messages/studio.ts'
import type { ITextDraft } from '../stores/ui.ts'
import type { IPage, IState } from '../types.ts'

/** Aria attribute the accessibility section edits as bilingual text. */
const ARIA_LABEL = 'label'

/** Accessibility fields of no node. */
const EMPTY_DEPTH = {
  ariaLabelZh: '',
  ariaLabelEn: '',
  ariaLabelKey: '',
  derivedRole: '',
  ariaRows: []
} as const

/** The aria-label row the inputs show: the typed draft until written, else the node's text. */
function ariaRow(
  nodeId: string,
  label: { readonly zh?: string; readonly en?: string; readonly refKey: string },
  draft: ITextDraft
) {
  /** Values the inputs show. */
  const text = draftTextValues(draft, nodeId, ARIA_LABEL, { zh: label.zh, en: label.en })
  return {
    nodeId,
    zhValue: text.zh,
    enValue: text.en,
    textChanged: text.changed,
    textKey: label.refKey,
    hasRef: label.refKey !== '',
    refText: label.refKey === '' ? '' : `$t:${label.refKey}`
  }
}

/** Projects the accessibility inspector state of the active node. */
export function computeSelectionDepth(stores: {
  readonly draft: { readonly page: IPage | undefined; readonly selected: string | undefined }
  readonly project: { readonly state: IState | undefined }
  readonly ui: { readonly locale: 'en' | 'zh'; readonly ariaTextDraft: ITextDraft }
}) {
  /** Localized studio messages. */
  const catalog = studioMessages[normalizeUiLocale(stores.ui.locale)]
  const { page, selected } = stores.draft
  const state = stores.project.state
  /** Selected node with its parent, when the page has it. */
  const located = page && state && selected ? locate(page.root, selected) : undefined
  if (!state || !selected || !located) {
    return { ...EMPTY_DEPTH, derivedRoleText: catalog.derivedAriaNone }
  }
  const node = located.node
  /** Part config of the node, for its implicit role. */
  const partConfig = lookupPart(buildPartLookup(state.units), node.part)?.config
  /** Bilingual aria-label of the node. */
  const ariaLabel = resolveI18nField(state.units, node.aria?.label)
  /** Implicit role; empty when the part has none. */
  const derivedRole = resolveDerivedAriaRole(partConfig, node)
  return {
    ariaLabelZh: ariaLabel.zh,
    ariaLabelEn: ariaLabel.en,
    ariaLabelKey: ariaLabel.refKey,
    derivedRole,
    derivedRoleText: derivedRole || catalog.derivedAriaNone,
    ariaRows: [ariaRow(selected, ariaLabel, stores.ui.ariaTextDraft)]
  }
}

export default defineDerive({
  reads: ['draft.page', 'draft.selected', 'project.state', 'ui.locale', 'ui.ariaTextDraft'],
  compute: 'computeSelectionDepth'
})
