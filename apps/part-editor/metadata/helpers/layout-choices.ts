/**
 * Choices of the inspector layout editor in the UI language: the direction and alignment buttons,
 * and the wrap, justification, count and spacing options of its selects.
 */
import { defineHelper } from '@migaia/part-host'
import type { studioMessages } from '../messages/studio.ts'
import type { ISpacingTokenOption } from './e4-ops.ts'

/** Message catalog of one UI locale. */
export type ILayoutCatalog = (typeof studioMessages)[keyof typeof studioMessages]

/** Message key of a catalog text. */
type IMessageKey = keyof ILayoutCatalog

/** One choice of a select. */
export type ILayoutChoice = { readonly value: string; readonly label: string }

/** Direction buttons with their labels. */
const DIRECTIONS = [
  ['row', 'layoutRow'],
  ['column', 'layoutColumn']
] as const satisfies readonly (readonly [string, IMessageKey])[]

/** Cross-axis alignment buttons with their labels. */
const ALIGNS = [
  ['start', 'layoutAlignStart'],
  ['center', 'layoutAlignCenter'],
  ['end', 'layoutAlignEnd'],
  ['stretch', 'layoutAlignStretch']
] as const satisfies readonly (readonly [string, IMessageKey])[]

/** Main-axis justification choices with their labels. */
const JUSTIFIES = [
  ['start', 'layoutJustifyStart'],
  ['center', 'layoutJustifyCenter'],
  ['end', 'layoutJustifyEnd'],
  ['between', 'layoutJustifyBetween'],
  ['around', 'layoutJustifyAround'],
  ['evenly', 'layoutJustifyEvenly']
] as const satisfies readonly (readonly [string, IMessageKey])[]

/** Grid column counts and child span counts offered. */
const COUNTS = ['1', '2', '3', '4', '6', '12'] as const

/** Buttons of `field`, the one holding `current` marked; each sends its value. */
export function layoutButtons(
  field: 'direction' | 'align',
  current: string,
  catalog: ILayoutCatalog
) {
  // Bounded: DIRECTIONS and ALIGNS are fixed `as const` lists of at most 4 entries.
  return (field === 'direction' ? DIRECTIONS : ALIGNS).map(([value, label]) => ({
    key: value,
    testId: `layout-${field}-${value}`,
    label: catalog[label],
    variant: value === current ? 'secondary' : 'outline',
    field,
    value
  }))
}

/** Wrap choices. */
export function wrapChoices(catalog: ILayoutCatalog): ILayoutChoice[] {
  return [
    { value: 'nowrap', label: catalog.layoutNowrap },
    { value: 'wrap', label: catalog.layoutWrapOn }
  ]
}

/** Justification choices. */
export function justifyChoices(catalog: ILayoutCatalog): ILayoutChoice[] {
  // Bounded: JUSTIFIES is a 6-entry `as const` list.
  return JUSTIFIES.map(([value, label]) => ({ value, label: catalog[label] }))
}

/** Choices of the spacing tokens. */
export function spacingChoices(spacing: readonly ISpacingTokenOption[]): ILayoutChoice[] {
  return spacing.map((option) => ({ value: option.px, label: option.label }))
}

/** Choices of the counts, labelled with `suffix` when given. */
export function countChoices(suffix: string): ILayoutChoice[] {
  // Bounded: COUNTS is a 6-entry `as const` list.
  return COUNTS.map((count) => ({ value: count, label: suffix ? `${count} ${suffix}` : count }))
}

export default defineHelper({})
