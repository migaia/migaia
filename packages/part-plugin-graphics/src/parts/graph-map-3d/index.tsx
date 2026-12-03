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
} from '../../engines/graph-map-3d/controller.ts'
import type { IGraphicsGraphMap3dProps } from '../../engines/graph-map-3d/types.ts'

export default definePart({
  escape: {
    reason: 'draws the graph in 3D with three.js or a 2D canvas and drives the camera',
    kind: 'native-render'
  },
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
    testId: 'string',
    resetLabel: 'string',
    zoomInLabel: 'string',
    zoomOutLabel: 'string',
    ariaLabel: 'string',
    emptyLabel: 'string'
  },
  events: ['hover', 'select', 'open'],
  examples: [
    {
      testId: 'graphics-graph-map-3d',
      graph: {
        nodes: [{ id: 'project:demo', kind: 'project', label: 'Demo Project' }],
        edges: []
      },
      width: 640,
      height: 420
    }
  ],
  editor: {
    title: { zh: '三维关系图谱', en: '3D Graph Map' },
    description: {
      zh: '可交互的三维节点与连线关系图谱',
      en: 'Interactive 3D node-and-edge relationship graph'
    },
    category: { zh: '图形与特效', en: 'Graphics & Effects' },
    examples: [
      {
        graph: {
          nodes: [
            { id: 'project:demo', kind: 'project', label: { zh: '示例项目', en: 'Demo Project' } },
            { id: 'page:orders', kind: 'page', label: { zh: '订单页', en: 'Orders Page' } },
            { id: 'store:orders', kind: 'store', label: { zh: '订单仓库', en: 'Orders Store' } },
            { id: 'derive:totals', kind: 'derive', label: { zh: '汇总派生', en: 'Totals' } },
            { id: 'effect:sync', kind: 'effect', label: { zh: '同步动作', en: 'Sync' } },
            { id: 'resource:api', kind: 'resource', label: { zh: '数据源', en: 'API' } }
          ],
          edges: [
            { from: 'project:demo', to: 'page:orders', kind: 'contains' },
            { from: 'page:orders', to: 'store:orders', kind: 'reads' },
            { from: 'derive:totals', to: 'store:orders', kind: 'reads' },
            { from: 'page:orders', to: 'derive:totals', kind: 'reads' },
            { from: 'page:orders', to: 'effect:sync', kind: 'triggers' },
            { from: 'effect:sync', to: 'resource:api', kind: 'calls' }
          ]
        },
        selection: 'project:demo',
        width: 320,
        height: 200
      }
    ]
  }
})

/** Interactive 3D metadata graph with Three.js instancing and Canvas2D fallback. */
export function GraphicsGraphMap3d(props: IGraphicsGraphMap3dProps) {
  /** Wrapper element ref hosting `data-graph3d-*` attributes. */
  const hostRef = useRef<HTMLDivElement | null>(null)
  /** Target canvas ref rendered by Three.js or Canvas2D fallback. */
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  /** Transparent 2D overlay canvas ref for collision-avoided labels. */
  const labelCanvasRef = useRef<HTMLCanvasElement | null>(null)
  /** Compact top-down minimap canvas ref. */
  const minimapCanvasRef = useRef<HTMLCanvasElement | null>(null)
  /** Floating hover tooltip ref. */
  const tooltipRef = useRef<HTMLDivElement | null>(null)
  /** Active imperative `GraphMap3dController` ref. */
  const controllerRef = useRef<GraphMap3dController | null>(null)
  /** Effective fallback CSS canvas width when container has not yet laid out. */
  const width = props.width ?? 760
  /** Effective fallback CSS canvas height when container has not yet laid out. */
  const height = props.height ?? 520
  /** Localized or symbol-only control labels (zero hard-coded English in library part). */
  const resetLabel = props.resetLabel ?? '↺'
  const zoomInLabel = props.zoomInLabel ?? '+'
  const zoomOutLabel = props.zoomOutLabel ?? '−'
  const ariaLabel = props.ariaLabel ?? ''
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
        controllerRef,
        labelCanvasRef.current,
        minimapCanvasRef.current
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
        width: props.width !== undefined ? `${props.width}px` : '100%',
        maxWidth: '100%',
        height: props.height !== undefined ? `${props.height}px` : '100%',
        minWidth: 0,
        background: 'var(--surface)',
        overflow: 'hidden',
        ...props.style
      }}
    >
      <canvas
        ref={canvasRef}
        tabIndex={0}
        aria-label={ariaLabel || undefined}
        style={{ width: '100%', height: '100%', display: 'block', outline: 'none' }}
      />
      <canvas
        ref={labelCanvasRef}
        aria-hidden="true"
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          pointerEvents: 'none'
        }}
      />
      <canvas
        ref={minimapCanvasRef}
        data-testid="graph3d-minimap"
        width={112}
        height={76}
        aria-hidden="true"
        style={{
          position: 'absolute',
          left: '10px',
          bottom: '10px',
          width: '112px',
          height: '76px',
          borderRadius: '6px',
          background: 'color-mix(in oklch, var(--bg) 82%, transparent)',
          border: '1px solid var(--line)',
          pointerEvents: 'none'
        }}
      />
      <div
        data-testid="graph3d-controls"
        style={{
          position: 'absolute',
          right: '10px',
          bottom: '10px',
          display: 'flex',
          gap: '4px',
          padding: '3px',
          borderRadius: '6px',
          background: 'color-mix(in oklch, var(--bg) 86%, transparent)',
          border: '1px solid var(--line)'
        }}
      >
        <button
          type="button"
          data-testid="graph3d-zoom-in"
          aria-label={zoomInLabel}
          title={zoomInLabel}
          onClick={() => controllerRef.current?.zoomBy(-32)}
          style={{
            padding: '2px 7px',
            fontSize: '12px',
            borderRadius: '4px',
            background: 'transparent',
            color: 'var(--text)',
            border: 'none',
            cursor: 'pointer'
          }}
        >
          +
        </button>
        <button
          type="button"
          data-testid="graph3d-zoom-out"
          aria-label={zoomOutLabel}
          title={zoomOutLabel}
          onClick={() => controllerRef.current?.zoomBy(32)}
          style={{
            padding: '2px 7px',
            fontSize: '12px',
            borderRadius: '4px',
            background: 'transparent',
            color: 'var(--text)',
            border: 'none',
            cursor: 'pointer'
          }}
        >
          −
        </button>
        <button
          type="button"
          data-testid="graph3d-reset"
          aria-label={resetLabel}
          title={resetLabel}
          onClick={() => controllerRef.current?.resetView()}
          style={{
            padding: '2px 7px',
            fontSize: '11px',
            borderRadius: '4px',
            background: 'transparent',
            color: 'var(--text)',
            border: 'none',
            cursor: 'pointer'
          }}
        >
          {resetLabel}
        </button>
      </div>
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
