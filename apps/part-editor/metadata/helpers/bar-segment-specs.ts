/**
 * Option tables of the top bar's mode and device width selects: the value each segment writes to
 * the UI store, its label (a message key or a literal mark) and its tooltip.
 */
import { defineHelper } from '@migaia/part-host'
import type { studioMessages } from '../messages/studio.ts'

/** Message key of a catalog text. */
type IMessageKey = keyof (typeof studioMessages)[keyof typeof studioMessages]

/** One segment: the value it writes, its label (a message key or a literal mark) and tooltip. */
export type ISegmentSpec<T> = {
  readonly value: T
  readonly label: IMessageKey | { readonly mark: string }
  readonly tipName: IMessageKey
  readonly tipDescription: IMessageKey
}

/** Select and interact mode; the value is `ui.selectMode`. */
export const MODE_SEGMENTS: readonly ISegmentSpec<boolean>[] = [
  {
    value: true,
    label: 'selectMode',
    tipName: 'selectMode',
    tipDescription: 'selectModeDesc'
  },
  {
    value: false,
    label: 'dragMode',
    tipName: 'dragMode',
    tipDescription: 'dragModeDesc'
  }
]

/** Canvas device widths, labelled by their pixel width; the value is `ui.deviceWidth`. */
export const WIDTH_SEGMENTS: readonly ISegmentSpec<'desktop' | 'tablet' | 'mobile'>[] = [
  {
    value: 'desktop',
    label: { mark: '1280' },
    tipName: 'deviceDesktop',
    tipDescription: 'deviceDesktopDesc'
  },
  {
    value: 'tablet',
    label: { mark: '768' },
    tipName: 'deviceTablet',
    tipDescription: 'deviceTabletDesc'
  },
  {
    value: 'mobile',
    label: { mark: '390' },
    tipName: 'deviceMobile',
    tipDescription: 'deviceMobileDesc'
  }
]

export default defineHelper({})
