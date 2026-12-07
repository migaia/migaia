/**
 * Layer extras sections and the request that applies one: `patch-node` turns it into the layer
 * patch of the selected node, built from the values the inspector shows for it.
 */
import { defineHelper } from '@migaia/part-host'
import type { IUiState } from '../stores/ui.ts'
import type { INodePatch, IPage } from '../types.ts'
import { shownExtrasFields } from './extras-fields.ts'
import { extrasPatch } from './extras-patch.ts'
import { SECTIONS } from './extras-section-specs.ts'
import { whenExprInvalid } from './extras-when.ts'
import { locate } from './tree.ts'

/** Layer extras sections; each applies one node layer. */
export const ExtrasSection = {
  motion: 'motion',
  hooks: 'hooks',
  form: 'form',
  when: 'when',
  template: 'template',
  context: 'context',
  agent: 'agent'
} as const

export type ExtrasSection = keyof typeof ExtrasSection

/** Request to apply section `section` of the selected node from its shown field values. */
export type IExtrasApply = { readonly op: 'extras-apply'; readonly section: ExtrasSection }

/** True when `detail` asks to apply a layer extras section. */
export function isExtrasApply(detail: unknown): detail is IExtrasApply {
  return (
    detail !== null &&
    typeof detail === 'object' &&
    (detail as { readonly op?: unknown }).op === 'extras-apply' &&
    Object.hasOwn(ExtrasSection, (detail as { readonly section?: unknown }).section as string)
  )
}

/**
 * Patch of `apply` on node `selected` of `page`; undefined when the node is gone or the typed
 * visibility condition is not a condition (the field says so and keeps the text).
 */
export function selectedExtrasPatch(
  page: IPage,
  selected: string,
  ui: IUiState,
  apply: IExtrasApply
): INodePatch | undefined {
  /** Selected node. */
  const node = locate(page.root, selected)?.node
  if (node === undefined) return undefined
  /** Field values shown for it. */
  const fields = shownExtrasFields(node, ui.extrasDraft)
  if (apply.section === 'when' && whenExprInvalid(fields)) return undefined
  return extrasPatch(apply.section, fields, node)
}

/** UI state with the draft fields of applied section `section` dropped; other typed fields stay. */
export function withoutSectionDraft(ui: IUiState, section: ExtrasSection): IUiState {
  /** Draft fields kept. */
  const fields = { ...ui.extrasDraft.fields }
  // Bounded: SECTIONS is a fixed 7-section table of at most 5 fields each.
  for (const spec of SECTIONS.find((entry) => entry.key === section)?.fields ?? [])
    delete fields[spec.field]
  return { ...ui, extrasDraft: { nodeId: ui.extrasDraft.nodeId, fields } }
}

export default defineHelper({})
