/**
 * Scope a `shadcn:resizable` shares with its composed panels and handle: the split direction, the
 * first panel's size in percent with its bounds, and the reporters that start a drag or step the
 * size from the keyboard.
 */
import { createContext } from 'react'

/** Split direction of a resizable group. */
export type IResizableDirection = 'horizontal' | 'vertical'

/** Panel side: `start` takes the group size, `end` takes the rest. */
export type IResizablePanelSide = 'start' | 'end'

/** Direction, size, bounds and reporters of the enclosing resizable group. */
export type IResizableScope = {
  readonly direction: IResizableDirection
  readonly size: number
  readonly min: number
  readonly max: number
  readonly startDrag: () => void
  readonly stepBy: (delta: number) => void
}

/** Scope outside any group: an even horizontal split whose drags and steps are dropped. */
export const ResizableScope = createContext<IResizableScope>({
  direction: 'horizontal',
  size: 50,
  min: 0,
  max: 100,
  startDrag: () => undefined,
  stepBy: () => undefined
})

/** Rounds `value` and clamps it within `[min, max]`. */
export function clampPercent(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(value)))
}

/** Flex basis of the panel on `side`: the group size for `start`, the remainder for `end`. */
export function panelBasis(size: number, side: IResizablePanelSide | undefined): string {
  if (side === 'end') return `${100 - size}%`
  return `${size}%`
}

/** Pointer position along the split axis of `rect`, in percent of its length. */
export function pointerPercent(
  direction: IResizableDirection,
  rect: DOMRect,
  x: number,
  y: number
): number {
  if (direction === 'vertical') return ((y - rect.top) / Math.max(1, rect.height)) * 100
  return ((x - rect.left) / Math.max(1, rect.width)) * 100
}

/** Size step of an arrow key on a handle: -5 for left or up, 5 for right or down, else 0. */
export function arrowStep(key: string): number {
  if (key === 'ArrowLeft' || key === 'ArrowUp') return -5
  if (key === 'ArrowRight' || key === 'ArrowDown') return 5
  return 0
}
