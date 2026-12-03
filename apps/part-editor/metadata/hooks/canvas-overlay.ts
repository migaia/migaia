/**
 * Canvas overlay hook: delegates iframe highlight tracking, hit-testing, and free-layout snapping
 * to @migaia/part-plugin-studio.
 */
import { defineHook } from '@migaia/part-host'
import { useCanvasOverlay as studioUseCanvasOverlay } from '@migaia/part-plugin-studio'
import type { ICanvasOverlayApi } from '../types.ts'

export default defineHook({
  use: 'useCanvasOverlay'
})

/** Hook wrapper returning the studio canvas overlay API. */
export function useCanvasOverlay(): ICanvasOverlayApi {
  return studioUseCanvasOverlay() as ICanvasOverlayApi
}
