/**
 * Interactive 3D metadata graph part (`graphics:graph-map-3d`): three.js instanced meshes with a
 * Canvas2D fallback, orbit/pan/zoom, fly-to selection and local-graph depth filtering. Its zoom and
 * reset buttons are `graphics:graph-control` children placed by metadata.
 */
import { useEffect, useRef } from 'react'
import { definePart } from '@migaia/part-host'
import * as chrome from '../../engines/graph-map-3d/chrome.ts'
import * as engine from '../../engines/graph-map-3d/controller.ts'
import type { IGraphicsGraphMap3dProps } from '../../engines/graph-map-3d/types.ts'

export default definePart({
  escape: {
    reason: 'draws the graph in 3D with three.js or a 2D canvas and drives the camera',
    kind: 'native-render'
  },
  library: 'graphics',
  component: 'GraphicsGraphMap3d',
  container: true,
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
    ariaLabel: 'string'
  },
  events: ['hover', 'select', 'open'],
  examples: [
    {
      testId: 'graphics-graph-map-3d',
      graph: { nodes: [{ id: 'project:demo', kind: 'project', label: 'Demo Project' }], edges: [] },
      width: 640,
      height: 420,
      ariaLabel: { zh: '项目关系图谱', en: 'Project graph' }
    },
    {
      localGraphDepth: 1,
      searchQuery: 'orders',
      kindFilters: ['page', 'store'],
      agentTrail: ['page:orders'],
      humanFocus: ['store:orders']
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
  /** Active imperative `GraphMap3dController` ref, shared with control children. */
  const controllerRef = useRef<engine.GraphMap3dController | null>(null)
  /** Controller parameters; the size falls back until the container has laid out. */
  const params = chrome.graph3dParams(props, props.width ?? 760, props.height ?? 520)

  useEffect(
    () =>
      engine.mountGraphMap3dController(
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
  }, Object.values(params))

  return (
    <chrome.GraphMap3dContext.Provider value={controllerRef}>
      <div
        ref={hostRef}
        {...(props.attrs as object)}
        data-testid={props.testId}
        data-graphics-part="graph-map-3d"
        data-graph3d-animating="false"
        className={props.className}
        style={chrome.graph3dHostStyle(props)}
      >
        <canvas
          ref={canvasRef}
          tabIndex={0}
          aria-label={props.ariaLabel || undefined}
          style={chrome.SCENE_CANVAS_STYLE}
        />
        <canvas ref={labelCanvasRef} aria-hidden="true" style={chrome.LABEL_CANVAS_STYLE} />
        <canvas
          ref={minimapCanvasRef}
          data-testid="graph3d-minimap"
          {...chrome.MINIMAP_SIZE}
          aria-hidden="true"
          style={chrome.MINIMAP_STYLE}
        />
        {props.children}
        <div ref={tooltipRef} style={chrome.TOOLTIP_STYLE} />
      </div>
    </chrome.GraphMap3dContext.Provider>
  )
}
