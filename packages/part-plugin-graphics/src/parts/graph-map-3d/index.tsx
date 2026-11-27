/**
 * Interactive 3D metadata relationship graph part (`graphics:graph-map-3d`) backed by
 * `three@0.187.0` instanced meshes + line segments with automatic Canvas2D fallback,
 * orbit/pan/zoom, fly-to selection, local-graph depth filtering, and Obsidian-like hover
 * highlighting.
 */
import { useEffect, useRef } from 'react'
import { definePart } from '@migaia/part-host'
import {
  mountGraphMap3dController,
  type GraphMap3dController,
  type IGraph3dControllerParams
} from './controller.ts'
import type { IGraphicsGraphMap3dProps } from './types.ts'

export default definePart({
  library: 'graphics',
  component: 'GraphicsGraphMap3d',
  props: {
    graph: 'object',
    selection: 'string',
    localGraphDepth: 'number',
    searchQuery: 'string',
    kindFilters: 'array',
    agentTrail: 'array',
    humanFocus: 'array',
    width: 'number',
    height: 'number',
    testId: 'string'
  },
  events: ['hover', 'select', 'open']
})

/** Interactive 3D metadata graph with Three.js instancing and Canvas2D fallback. */
export function GraphicsGraphMap3d(props: IGraphicsGraphMap3dProps) {
  /** Wrapper element ref hosting `data-graph3d-*` attributes. */
  const hostRef = useRef<HTMLDivElement | null>(null)
  /** Target canvas ref rendered by Three.js or Canvas2D fallback. */
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  /** Floating hover tooltip ref. */
  const tooltipRef = useRef<HTMLDivElement | null>(null)
  /** Active imperative `GraphMap3dController` ref. */
  const controllerRef = useRef<GraphMap3dController | null>(null)
  /** Effective CSS canvas width. */
  const width = props.width ?? 760
  /** Effective CSS canvas height. */
  const height = props.height ?? 520
  /** Controller parameters snapshot. */
  const params: IGraph3dControllerParams = {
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
  /** Optional explicit `data-testid` override. */
  const testAttr = props.testId !== undefined ? { 'data-testid': props.testId } : undefined

  useEffect(
    () =>
      mountGraphMap3dController(
        hostRef.current,
        canvasRef.current,
        tooltipRef.current,
        params,
        controllerRef
      ),
    []
  )

  useEffect(() => {
    controllerRef.current?.update(params)
  }, [
    props.graph,
    props.selection,
    props.localGraphDepth,
    props.searchQuery,
    props.kindFilters,
    props.agentTrail,
    props.humanFocus,
    width,
    height,
    props.onHover,
    props.onSelect,
    props.onOpen
  ])

  return (
    <div
      ref={hostRef}
      {...(props.attrs as object)}
      {...testAttr}
      data-graphics-part="graph-map-3d"
      data-graph3d-animating="false"
      className={props.className}
      style={{
        position: 'relative',
        width,
        height,
        background: 'var(--surface)',
        overflow: 'hidden',
        ...props.style
      }}
    >
      <canvas ref={canvasRef} style={{ width: '100%', height: '100%', display: 'block' }} />
      <div
        ref={tooltipRef}
        style={{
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
        }}
      />
    </div>
  )
}
