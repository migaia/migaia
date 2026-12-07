/**
 * Layer extras sections as the inspector shows them: one section per node layer, each with its
 * fields, their controls, labels, choices and placeholders in the UI language, and their shown
 * values.
 */
import { defineHelper } from '@migaia/part-host'
import { whenExprInvalid } from './extras-when.ts'
import type { studioMessages } from '../messages/studio.ts'
import {
  EXTRAS_DEFAULTS,
  FORM_ENGINE_BUILTIN,
  MOTION_PRESETS,
  type IExtrasFields
} from './extras-fields.ts'
import {
  SECTIONS,
  type IFieldSpec,
  type IMessageKey,
  type ISectionSpec
} from './extras-section-specs.ts'

/** Message catalog of one UI locale. */
type ICatalog = (typeof studioMessages)[keyof typeof studioMessages]

/** Message key of each motion preset label. */
const PRESET_LABELS = {
  none: 'motionNone',
  fade: 'motionFade',
  slide: 'motionSlide',
  scale: 'motionScale'
} as const satisfies Record<(typeof MOTION_PRESETS)[number], IMessageKey>

/** Choices of a select field in the UI language. */
function fieldChoices(field: string, catalog: ICatalog) {
  if (field === 'formEngine')
    return [
      { value: FORM_ENGINE_BUILTIN, label: catalog.formBuiltin },
      { value: 'rhf', label: catalog.formStandard },
      { value: 'mini', label: catalog.formLightweight }
    ]
  // Bounded: MOTION_PRESETS is a 4-entry `as const` list.
  return MOTION_PRESETS.map((value) => ({ value, label: catalog[PRESET_LABELS[value]] }))
}

/** Placeholder of a field: its message for a text input, its default for a number input. */
function fieldPlaceholder(spec: IFieldSpec, catalog: ICatalog): string {
  if (spec.hint !== undefined) return catalog[spec.hint]
  return Object.hasOwn(EXTRAS_DEFAULTS, spec.field)
    ? EXTRAS_DEFAULTS[spec.field as keyof typeof EXTRAS_DEFAULTS]
    : ''
}

/** View of one field of `section` with its shown value. */
function fieldView(
  section: ISectionSpec,
  spec: IFieldSpec,
  fields: IExtrasFields,
  catalog: ICatalog
) {
  /** Shown value. */
  const value = fields[spec.field]
  /** True for an input. */
  const isInput = spec.control === 'text' || spec.control === 'number'
  return {
    key: spec.field,
    field: spec.field,
    section: section.key,
    testId: `extras-${spec.field}`,
    label: catalog[spec.label],
    showLabel: spec.control !== 'switch',
    isInput,
    isSelect: spec.control === 'select',
    isSwitch: spec.control === 'switch',
    inputType: spec.control === 'number' ? 'number' : 'text',
    mono: spec.control === 'number',
    placeholder: isInput ? fieldPlaceholder(spec, catalog) : '',
    value: typeof value === 'string' ? value : '',
    checked: value === true,
    choices: spec.control === 'select' ? fieldChoices(spec.field, catalog) : [],
    error: spec.field === 'whenExpr' && whenExprInvalid(fields) ? catalog.whenExprInvalid : '',
    commits: !section.hasApply
  }
}

/** Sections of the shown field values `fields` in the UI language of `catalog`. */
export function extrasSections(fields: IExtrasFields, catalog: ICatalog) {
  // Bounded: SECTIONS is a fixed 6-section table of at most 5 fields each.
  return SECTIONS.map((section) => ({
    key: section.key,
    testId: section.testId,
    title: catalog[section.title],
    hasApply: section.hasApply,
    applyTestId: `extras-apply-${section.key}`,
    fields: section.fields.map((spec) => fieldView(section, spec, fields, catalog))
  }))
}

export default defineHelper({})
