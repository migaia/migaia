/**
 * GPU-accelerated relationship graph map part (`graphics:graph-map`): WebGL2 instanced points &
 * lines with automatic Canvas2D fallback, deterministic O(V + E) radial layout, O(1) spatial-grid
 * picking, keyboard edge navigation, and visually hidden accessible list mirror.
 */
import { useEffect, useRef } from 'react'
import { definePart } from '@migaia/part-host'
import {
  mountGraphMapController,
  type GraphMapController,
  type IGraphMapControllerParams
} from '../../engines/graph-map/controller.ts'
import {
  DARK_GRAPH_PALETTE,
  LIGHT_GRAPH_PALETTE,
  type IGraphicsGraphMapProps
} from '../../engines/graph-map/types.ts'

export default definePart({
  escape: {
    reason: 'draws the graph with WebGL2 or a 2D canvas and picks nodes by position',
    kind: 'native-render'
  },
  examples: [
    {
      testId: 'graphics-graph-map',
      graph: {
        nodes: [
          { id: 'page:orders', kind: 'page', label: { zh: '订单页', en: 'Orders Page' } },
          { id: 'store:orders', kind: 'store', label: { zh: '订单仓库', en: 'Orders Store' } },
          { id: 'derive:totals', kind: 'derive', label: { zh: '汇总统计', en: 'Totals Derive' } },
          { id: 'effect:sync', kind: 'effect', label: { zh: '同步任务', en: 'Sync Effect' } },
          { id: 'resource:api', kind: 'resource', label: { zh: '订单接口', en: 'Orders API' } },
          { id: 'part:table', kind: 'part', label: { zh: '订单表格', en: 'Orders Table' } }
        ],
        edges: [
          { from: 'page:orders', to: 'part:table', kind: 'uses' },
          { from: 'page:orders', to: 'store:orders', kind: 'reads' },
          { from: 'derive:totals', to: 'store:orders', kind: 'reads' },
          { from: 'page:orders', to: 'derive:totals', kind: 'reads' },
          { from: 'page:orders', to: 'effect:sync', kind: 'triggers' },
          { from: 'effect:sync', to: 'resource:api', kind: 'calls' }
        ]
      },
      selection: 'page:orders',
      highlight: ['page:orders', 'store:orders', 'derive:totals'],
      layout: 'radial',
      theme: 'dark',
      width: 320,
      height: 200
    }
  ],
  library: 'graphics',
  component: 'GraphicsGraphMap',
  editor: {
    title: { zh: '关系图谱', en: 'Graph Map' },
    description: {
      zh: '平面节点与连线关系图谱视图',
      en: 'Interactive 2D node-and-edge graph view'
    },
    category: { zh: '图形与特效', en: 'Graphics & Effects' }
  },
  props: {
    graph: 'object',
    focus: 'array',
    highlight: 'array',
    trail: 'array',
    pulse: 'array',
    selection: 'string',
    layout: { type: 'string', options: ['radial'] },
    theme: { type: 'string', options: ['dark', 'light'] },
    width: 'number',
    height: 'number',
    testId: 'string'
  },
  events: ['hover', 'select', 'focus', 'open']
})

/** Visually hidden CSS style for the screen-reader accessible node list mirror. */
const SR_ONLY_STYLE = {
  position: 'absolute',
  width: 1,
  height: 1,
  padding: 0,
  margin: -1,
  overflow: 'hidden',
  clip: 'rect(0, 0, 0, 0)',
  whiteSpace: 'nowrap',
  border: 0
} as const

/** Data-bound WebGL2 instanced relationship graph map with automatic Canvas2D fallback. */
export function GraphicsGraphMap(props: IGraphicsGraphMapProps) {
  /** Wrapper ref hosting keyboard focus and `data-graph-*` verification attributes. */
  const hostRef = useRef<HTMLDivElement | null>(null)
  /** Target `<canvas>` ref rendered via WebGL2 or Canvas2D. */
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  /** Active imperative `GraphMapController` ref for incremental prop updates. */
  const controllerRef = useRef<GraphMapController | null>(null)
  /** Effective CSS canvas width. */
  const width = props.width ?? 640
  /** Effective CSS canvas height. */
  const height = props.height ?? 400
  /** Effective theme mode (`dark` default matching 天枢 primary identity). */
  const theme = props.theme ?? 'dark'
  /** Active palette background color. */
  const palette = theme === 'light' ? LIGHT_GRAPH_PALETTE : DARK_GRAPH_PALETTE
  /** Snapshot of imperative parameters passed to the controller. */
  const params: IGraphMapControllerParams = {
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
  /** Optional explicit `data-testid` override. */
  const testAttr = props.testId !== undefined ? { 'data-testid': props.testId } : undefined
  /** Nodes rendered into the screen-reader accessible mirror list. */
  const mirrorNodes = props.graph?.nodes ?? []

  useEffect(
    () => mountGraphMapController(hostRef.current, canvasRef.current, params, controllerRef),
    []
  )

  useEffect(() => {
    controllerRef.current?.updateParams(params)
  }, [
    props.graph,
    props.focus,
    props.highlight,
    props.trail,
    props.pulse,
    props.selection,
    theme,
    width,
    height,
    props.onHover,
    props.onSelect,
    props.onFocus,
    props.onOpen
  ])

  return (
    <div
      ref={hostRef}
      tabIndex={0}
      role="application"
      aria-label="Project graph map"
      {...(props.attrs as object)}
      {...testAttr}
      data-graphics-part="graph-map"
      data-graph-ready="false"
      data-graph-theme={theme}
      className={props.className}
      style={{
        position: 'relative',
        width,
        height,
        background: palette.backgroundCss,
        overflow: 'hidden',
        ...props.style
      }}
    >
      <canvas ref={canvasRef} style={{ width: '100%', height: '100%', display: 'block' }} />
      <ul role="listbox" aria-label="Graph nodes" style={SR_ONLY_STYLE}>
        {mirrorNodes.map((node) => (
          <li
            key={node.id}
            role="option"
            aria-selected={props.selection === node.id}
            data-mirror-node={node.id}
          >
            {`${node.kind}: ${node.label}`}
          </li>
        ))}
      </ul>
    </div>
  )
}
