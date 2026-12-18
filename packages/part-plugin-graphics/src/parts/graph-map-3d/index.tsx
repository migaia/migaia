/**
 * Interactive 3D metadata graph part (`graphics:graph-map-3d`): three.js instanced meshes with a
 * Canvas2D fallback, orbit/pan/zoom, fly-to selection and local-graph depth filtering. Its zoom and
 * reset buttons are `graphics:graph-control` children placed by metadata.
 */
import { definePart } from '@migaia/part-host'
import * as chrome from '../../engines/graph-map-3d/chrome.ts'
import { useGraphMap3d } from '../../engines/graph-map-3d/use-graph-map.ts'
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
    layers: { type: 'object', rules: 'graphics:map-layers' },
    colors: { type: 'object', rules: 'graphics:map-colors' },
    camera: { type: 'object', rules: 'graphics:map-camera' },
    gestures: { type: 'object', rules: 'graphics:map-gestures' },
    labels: { type: 'object', rules: 'graphics:map-labels' },
    scene: { type: 'object', rules: 'graphics:map-scene' },
    panels: { type: 'object', rules: 'graphics:map-panels' },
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
  /** Elements the map draws into, its controller and the parameters in force. */
  const {
    hostRef,
    canvasRef,
    labelCanvasRef,
    minimapCanvasRef,
    tooltipRef,
    controllerRef,
    params
  } = useGraphMap3d(props)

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
          width={params.panels.overview.width}
          height={params.panels.overview.height}
          aria-hidden="true"
          style={chrome.overviewStyle(params.panels)}
        />
        {props.children}
        <div ref={tooltipRef} style={chrome.hintStyle(params.panels)} />
      </div>
    </chrome.GraphMap3dContext.Provider>
  )
}
