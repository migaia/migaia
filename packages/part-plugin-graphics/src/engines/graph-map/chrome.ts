/**
 * React-side chrome of `graphics:graph-map`: controller parameters built from the part props and
 * the inline styles of the host, the canvas and the visually hidden node list.
 */
import type { CSSProperties } from 'react'
import type { IGraphMapControllerParams } from './controller.ts'
import type { IGraphicsGraphMapProps, IGraphMapPalette } from './types.ts'

/** Visually hidden style of the screen-reader node list mirror. */
export const SR_ONLY_STYLE: CSSProperties = {
  position: 'absolute',
  width: 1,
  height: 1,
  padding: 0,
  margin: -1,
  overflow: 'hidden',
  clip: 'rect(0, 0, 0, 0)',
  whiteSpace: 'nowrap',
  border: 0
}

/** Canvas filling the host. */
export const MAP_CANVAS_STYLE: CSSProperties = { width: '100%', height: '100%', display: 'block' }

/** Controller parameters for the current props and the effective theme and size. */
export function graphMapParams(
  props: IGraphicsGraphMapProps,
  theme: 'dark' | 'light',
  width: number,
  height: number
): IGraphMapControllerParams {
  return {
    graph: props.graph,
    focus: props.focus,
    highlight: props.highlight,
    trail: props.trail,
    pulse: props.pulse,
    selection: props.selection,
    theme,
    width,
    height,
    onHover: props.onHover,
    onSelect: props.onSelect,
    onFocus: props.onFocus,
    onOpen: props.onOpen
  }
}

/** Host style sized to `width` × `height` on the palette background; caller styles win. */
export function graphMapHostStyle(
  props: IGraphicsGraphMapProps,
  width: number,
  height: number,
  palette: IGraphMapPalette
): CSSProperties {
  return {
    position: 'relative',
    width,
    height,
    background: palette.backgroundCss,
    overflow: 'hidden',
    ...props.style
  }
}
