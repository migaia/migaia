/**
 * Canvas frame rows: the pixel ruler ticks above the preview, and the device frame's width class
 * and label for the chosen device width.
 */
import { defineHelper } from '@migaia/part-host'
import type { IPage } from '../types.ts'

/** Ruler tick positions in pixels, every 160 from the left edge. */
const RULER_TICKS = [0, 160, 320, 480, 640, 800, 960, 1120] as const

/** Viewport width in pixels and the frame width class of each device preset. */
const DEVICE_FRAMES = {
  desktop: { px: 1280, width: 'w-[1280px] max-w-[1280px]' },
  tablet: { px: 768, width: 'w-[768px] max-w-[768px]' },
  mobile: { px: 390, width: 'w-[390px] max-w-[390px]' }
} as const

/** Device preset names, the keys of `DEVICE_FRAMES`. */
type IDeviceKey = keyof typeof DEVICE_FRAMES

/** Classes every device frame shares; the width class is added per preset. */
const FRAME_CLASS =
  'relative mx-auto flex min-h-0 shrink-0 flex-col overflow-hidden rounded-lg border border-border bg-background shadow-sm'

/** Rows of the ruler strip, one per tick. */
export function rulerRows() {
  // Bounded: eight fixed ticks.
  return RULER_TICKS.map((tick) => ({ key: String(tick), text: String(tick) }))
}

/** Device key, frame class and `route · width` label of the frame for `device` showing `page`. */
export function deviceFrame(device: string, page: IPage | undefined) {
  /** Known preset, desktop for anything else. */
  const deviceKey: IDeviceKey = device in DEVICE_FRAMES ? (device as IDeviceKey) : 'desktop'
  /** Width and class of that preset. */
  const frame = DEVICE_FRAMES[deviceKey]
  /** Route the page serves, else its id as a path. */
  const route =
    (page as { readonly route?: string } | undefined)?.route ?? (page?.id ? `/${page.id}` : '/')
  return {
    deviceKey,
    frameClass: `${FRAME_CLASS} ${frame.width}`,
    frameLabel: `${route} · ${frame.px}px`
  }
}

export default defineHelper({})
