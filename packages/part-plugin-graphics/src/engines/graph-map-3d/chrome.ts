/**
 * React-side chrome of `graphics:graph-map-3d`: the context its `graphics:graph-control` children
 * read the controller from, the controller parameters built from the part props, and the fixed
 * inline styles of the canvases and tooltip the controller draws into.
 */
import { createContext, type CSSProperties, type RefObject } from 'react'
import type { GraphMap3dController, IGraph3dControllerParams } from './controller.ts'
import type { IGraphicsGraphMap3dProps } from './types.ts'

/** Controller of the nearest 3D graph map; `undefined` outside one, so a control there does nothing. */
export const GraphMap3dContext = createContext<RefObject<GraphMap3dController | null> | undefined>(
  undefined
)

/** Controller parameters for the current props; `width`/`height` are the effective sizes. */
export function graph3dParams(
  props: IGraphicsGraphMap3dProps,
  width: number,
  height: number
): IGraph3dControllerParams {
  return {
    graph: props.graph,
    selection: props.selection,
    localGraphDepth: props.localGraphDepth,
    searchQuery: props.searchQuery,
    kindFilters: props.kindFilters,
    agentTrail: props.agentTrail,
    humanFocus: props.humanFocus,
    width,
    height,
    onHover: props.onHover,
    onSelect: props.onSelect,
    onOpen: props.onOpen
  }
}

/** Host style: fixed size when given, else fill the container; caller styles win. */
export function graph3dHostStyle(props: IGraphicsGraphMap3dProps): CSSProperties {
  return {
    position: 'relative',
    width: props.width !== undefined ? `${props.width}px` : '100%',
    maxWidth: '100%',
    height: props.height !== undefined ? `${props.height}px` : '100%',
    minWidth: 0,
    background: 'var(--surface)',
    overflow: 'hidden',
    ...props.style
  }
}

/** Main scene canvas filling the host. */
export const SCENE_CANVAS_STYLE: CSSProperties = {
  width: '100%',
  height: '100%',
  display: 'block',
  outline: 'none'
}

/** Transparent overlay canvas for collision-avoided node labels. */
export const LABEL_CANVAS_STYLE: CSSProperties = {
  position: 'absolute',
  inset: 0,
  width: '100%',
  height: '100%',
  pointerEvents: 'none'
}

/** Pixel size of the top-down minimap canvas. */
export const MINIMAP_SIZE = { width: 112, height: 76 } as const

/** Bottom-left minimap canvas. */
export const MINIMAP_STYLE: CSSProperties = {
  position: 'absolute',
  left: '10px',
  bottom: '10px',
  width: `${MINIMAP_SIZE.width}px`,
  height: `${MINIMAP_SIZE.height}px`,
  borderRadius: '6px',
  background: 'color-mix(in oklch, var(--bg) 82%, transparent)',
  border: '1px solid var(--line)',
  pointerEvents: 'none'
}

/** Hover tooltip the controller positions and fills; hidden until a node is hovered. */
export const TOOLTIP_STYLE: CSSProperties = {
  display: 'none',
  position: 'absolute',
  pointerEvents: 'none',
  padding: '2px 8px',
  borderRadius: '6px',
  background: 'var(--bg)',
  border: '1px solid var(--line)',
  color: 'var(--text)',
  fontSize: '12px',
  whiteSpace: 'nowrap'
}
