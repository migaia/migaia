/**
 * Choices of the top bar's mode, grid and device width controls: the current value of each, the
 * options of the two selects, and the tooltip of each select naming its current option.
 */
import { defineHelper } from '@migaia/part-host'
import type { studioMessages } from '../messages/studio.ts'
import { keyMarks } from './key-marks.ts'
import { MODE_SEGMENTS, WIDTH_SEGMENTS, type ISegmentSpec } from './bar-segment-specs.ts'

/** Message catalog of one UI locale. */
type ICatalog = (typeof studioMessages)[keyof typeof studioMessages]

/** One select option: the value it writes and its label. */
type IBarOption = { readonly id: string; readonly label: string }

/** Mode option label: the mode's name and its shortcut key. */
function modeLabel(spec: ISegmentSpec<boolean>, catalog: ICatalog): string {
  /** Shown name of the mode. */
  const name = typeof spec.label === 'string' ? catalog[spec.label] : spec.label.mark
  return `${name} (${spec.value ? keyMarks.mode.select : keyMarks.mode.drag})`
}

/** Spec of the current value; the first spec when none matches. */
function currentSpec<T>(specs: readonly ISegmentSpec<T>[], value: T): ISegmentSpec<T> {
  // Bounded: each spec table is fixed, with at most three entries.
  return specs.find((spec) => spec.value === value) ?? specs[0]!
}

/** Mode, grid and device width choices of the UI state `ui`. */
export function barSegments(
  ui: {
    readonly selectMode: boolean
    readonly showGrid: boolean
    readonly deviceWidth: 'desktop' | 'tablet' | 'mobile'
  },
  catalog: ICatalog
) {
  /** Spec of the current mode. */
  const mode = currentSpec(MODE_SEGMENTS, ui.selectMode !== false)
  /** Spec of the current device width. */
  const width = currentSpec(WIDTH_SEGMENTS, ui.deviceWidth ?? 'desktop')
  // Bounded: both spec tables are fixed, with at most three entries.
  const modeOptions: readonly IBarOption[] = MODE_SEGMENTS.map((spec) => ({
    id: spec.value ? 'select' : 'drag',
    label: modeLabel(spec, catalog)
  }))
  const widthOptions: readonly IBarOption[] = WIDTH_SEGMENTS.map((spec) => ({
    id: spec.value,
    label: catalog[spec.tipName]
  }))
  return {
    modeValue: mode.value ? 'select' : 'drag',
    modeOptions,
    modeTipName: catalog[mode.tipName],
    modeTipDescription: catalog[mode.tipDescription],
    gridOn: ui.showGrid !== false,
    widthValue: width.value,
    widthOptions,
    widthTipName: catalog[width.tipName],
    widthTipDescription: catalog[width.tipDescription]
  }
}

export default defineHelper({})
