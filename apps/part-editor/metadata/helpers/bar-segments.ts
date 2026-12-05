/**
 * Segment rows of the top bar's mode, snap and device width groups: each button's label, the value
 * its press writes to the UI store, whether it is the active one, and its tooltip.
 */
import { defineHelper } from '@migaia/part-host'
import type { studioMessages } from '../messages/studio.ts'
import {
  MODE_SEGMENTS,
  SNAP_SEGMENTS,
  WIDTH_SEGMENTS,
  type ISegmentSpec
} from './bar-segment-specs.ts'

/** Message catalog of one UI locale. */
type ICatalog = (typeof studioMessages)[keyof typeof studioMessages]

/** Class of every segment button; the active one adds the theme's `ts-on` mark. */
const SEGMENT_CLASS = 'h-6 rounded-[4px] px-2 text-[11px]'

/** Rows of one segment group with `active` the current value. */
function segmentRows<T>(specs: readonly ISegmentSpec<T>[], active: T, catalog: ICatalog) {
  // Bounded: each group is a fixed table of at most three segments.
  return specs.map((spec) => {
    /** True for the segment of the current value. */
    const pressed = spec.value === active
    return {
      key: String(spec.value),
      value: spec.value,
      label: typeof spec.label === 'string' ? catalog[spec.label] : spec.label.mark,
      pressed,
      variant: pressed ? 'secondary' : 'ghost',
      className: pressed ? `ts-on ${SEGMENT_CLASS}` : SEGMENT_CLASS,
      tipName: catalog[spec.tipName],
      tipDescription: catalog[spec.tipDescription],
      keys: spec.keys,
      hasKeys: spec.keys !== ''
    }
  })
}

/** Mode, snap and device width segment rows of the UI state `ui`. */
export function barSegments(
  ui: {
    readonly selectMode: boolean
    readonly showGrid: boolean
    readonly deviceWidth: 'desktop' | 'tablet' | 'mobile'
  },
  catalog: ICatalog
) {
  return {
    modeSegments: segmentRows(MODE_SEGMENTS, ui.selectMode !== false, catalog),
    snapSegments: segmentRows(SNAP_SEGMENTS, ui.showGrid !== false, catalog),
    widthSegments: segmentRows(WIDTH_SEGMENTS, ui.deviceWidth ?? 'desktop', catalog)
  }
}

export default defineHelper({})
