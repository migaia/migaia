/**
 * Scope a `shadcn:carousel` shares with its composed slides, steps and dots: the active slide, the
 * slide count, whether stepping wraps, and the reporter for a newly picked slide.
 */
import { createContext } from 'react'

/** Active slide, slide count, wrap flag and slide reporter of the enclosing carousel. */
export type ICarouselScope = {
  readonly index: number
  readonly count: number
  readonly loop: boolean
  readonly go: (index: number) => void
}

/** Scope outside any carousel: one slide, no wrapping, picks dropped. */
export const CarouselScope = createContext<ICarouselScope>({
  index: 0,
  count: 1,
  loop: false,
  go: () => undefined
})

/**
 * Slide `delta` steps from the active one, wrapping when the carousel loops. Returns `-1` when the
 * step would leave the slides of a carousel that does not loop.
 */
export function carouselStepTarget(scope: ICarouselScope, delta: number): number {
  /** Target before wrapping or bounds checks. */
  const target = scope.index + delta
  if (scope.count <= 0) return -1
  if (scope.loop) return ((target % scope.count) + scope.count) % scope.count
  return target < 0 || target >= scope.count ? -1 : target
}
