/**
 * Appearance section radius and shadow selects. Each option is the selected node's class list with
 * that step, so the select value is the class list a pick writes through patch-node.
 */
import { defineDerive, normalizeUiLocale } from '@migaia/part-host'
import {
  SURFACE_STEPS,
  surfaceStep,
  withSurfaceStep,
  type ISurfaceProperty
} from '../helpers/surface-tokens.ts'
import { locate } from '../helpers/tree.ts'
import { studioMessages } from '../messages/studio.ts'
import type { IPage } from '../types.ts'

/** Message key naming each scale step. */
const STEP_LABEL_KEYS = {
  sm: 'tokenSm',
  md: 'tokenMd',
  lg: 'tokenLg',
  xl: 'tokenXl',
  none: 'tokenNone'
} as const

/** Labels of the scale steps in one locale. */
type IStepLabels = (typeof studioMessages)['en'] | (typeof studioMessages)['zh']

/** Value of the `property` select: the class list with its current step, or empty when unset. */
function surfaceValue(className: string, property: ISurfaceProperty): string {
  /** Step the class list sets. */
  const step = surfaceStep(className, property)
  return step === '' ? '' : withSurfaceStep(className, property, step)
}

/** Options of the `property` select: the class list each step makes, by its local name. */
function surfaceOptions(className: string, property: ISurfaceProperty, t: IStepLabels) {
  return SURFACE_STEPS.map((step) => ({
    id: withSurfaceStep(className, property, step),
    label: t[STEP_LABEL_KEYS[step]]
  }))
}

/** Surface selects view model. */
export function computeSurfaceView(stores: {
  readonly draft: { readonly page: IPage | undefined; readonly selected: string | undefined }
  readonly ui: { readonly locale: 'en' | 'zh' }
}) {
  const { page, selected } = stores.draft
  /** Class list of the selected node. */
  const className = (page && selected ? locate(page.root, selected)?.node.className : '') ?? ''
  /** Localized studio messages. */
  const t = studioMessages[normalizeUiLocale(stores.ui.locale)]
  return {
    radiusValue: surfaceValue(className, 'radius'),
    shadowValue: surfaceValue(className, 'shadow'),
    radiusOptions: surfaceOptions(className, 'radius', t),
    shadowOptions: surfaceOptions(className, 'shadow', t)
  }
}

export default defineDerive({
  reads: ['draft.page', 'draft.selected', 'ui.locale'],
  compute: 'computeSurfaceView'
})
