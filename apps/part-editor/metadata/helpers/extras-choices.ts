/**
 * Choices of the select fields of the layer extras sections in the UI language: the motion presets,
 * the form engines, and the context units a node can share with its subtree.
 */
import { defineHelper } from '@migaia/part-host'
import { PAGE_SETTINGS_NONE } from '@migaia/part-plugin-studio'
import type { studioMessages } from '../messages/studio.ts'
import {
  FORM_ENGINE_BUILTIN,
  MOTION_PRESETS,
  fieldText,
  type IExtrasFields
} from './extras-fields.ts'
import type { IMessageKey } from './extras-section-specs.ts'

/** Message catalog of one UI locale. */
type ICatalog = (typeof studioMessages)[keyof typeof studioMessages]

/** One choice of a select. */
export type IExtrasChoice = { readonly value: string; readonly label: string }

/** Message key of each motion preset label. */
const PRESET_LABELS = {
  none: 'motionNone',
  fade: 'motionFade',
  slide: 'motionSlide',
  scale: 'motionScale'
} as const satisfies Record<(typeof MOTION_PRESETS)[number], IMessageKey>

/** Choices of a select field in the UI language; `contexts` are the project's context units. */
export function fieldChoices(
  field: string,
  catalog: ICatalog,
  contexts: readonly IExtrasChoice[]
): IExtrasChoice[] {
  if (field === 'contextId')
    return [{ value: PAGE_SETTINGS_NONE, label: catalog.settingsNone }, ...contexts]
  if (field === 'formEngine')
    return [
      { value: FORM_ENGINE_BUILTIN, label: catalog.formBuiltin },
      { value: 'rhf', label: catalog.formStandard },
      { value: 'mini', label: catalog.formLightweight }
    ]
  // Bounded: MOTION_PRESETS is a 4-entry `as const` list.
  return MOTION_PRESETS.map((value) => ({ value, label: catalog[PRESET_LABELS[value]] }))
}

/** Context id picked in `fields`; undefined for none, which removes the context. */
export function contextValue(fields: IExtrasFields): string | undefined {
  /** Picked id. */
  const id = fieldText(fields, 'contextId')
  return id === '' || id === PAGE_SETTINGS_NONE ? undefined : id
}

export default defineHelper({})
