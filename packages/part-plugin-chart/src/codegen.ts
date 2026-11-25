/**
 * `@migaia/part-plugin-chart/codegen`: Configurable `@migaia/part-host/sdk` plugins for ALL four
 * chart libraries (ECharts, Lightweight Financial Charts, Vega-Lite, Recharts), each pointing to
 * its own package subpath so unused chart libraries are never imported or bundled.
 */
import {
  definePartLibraryPlugin,
  type ICodegenPageNode,
  type IPartCheckPayload,
  type IPartHostPlugin
} from '@migaia/part-host/sdk'

/** Options accepted by `echartsCodegenPlugin(options)`. */
export type IEchartsCodegenPluginOptions = {
  /** Optional custom specifier override (default: `'@migaia/part-plugin-chart/echarts'`). */
  readonly moduleSpecifier?: string
}

/** Options accepted by `lightweightCodegenPlugin(options)`. */
export type ILightweightCodegenPluginOptions = {
  /** Optional custom specifier override (default: `'@migaia/part-plugin-chart/lightweight'`). */
  readonly moduleSpecifier?: string
}

/** Options accepted by `vegaCodegenPlugin(options)`. */
export type IVegaCodegenPluginOptions = {
  /** Optional custom specifier override (default: `'@migaia/part-plugin-chart/vega'`). */
  readonly moduleSpecifier?: string
  /** Enforce renderable Vega-Lite top-level spec keys during `check` (default: `true`). */
  readonly strictSpec?: boolean
}

/** Options accepted by `rechartsCodegenPlugin(options)`. */
export type IRechartsCodegenPluginOptions = {
  /** Optional custom specifier override (default: `'@migaia/part-plugin-chart/recharts'`). */
  readonly moduleSpecifier?: string
  /** Enforce Recharts child parts live inside `chart:recharts` during `check` (default: `true`). */
  readonly strictParent?: boolean
}

/** Options accepted by `chartCodegenPlugins(options)`. */
export type IChartBundlePluginOptions = {
  readonly echarts?: boolean | IEchartsCodegenPluginOptions
  readonly lightweight?: boolean | ILightweightCodegenPluginOptions
  readonly vega?: boolean | IVegaCodegenPluginOptions
  readonly recharts?: boolean | IRechartsCodegenPluginOptions
}

/** Renderable Vega-Lite top-level keys (compile-time constant domain). */
const VEGA_SPEC_KEYS = [
  'mark',
  'layer',
  'concat',
  'hconcat',
  'vconcat',
  'facet',
  'repeat',
  'spec'
] as const

/** Recharts child part ids that must live inside a `chart:recharts` container. */
const RECHARTS_CHILD_PARTS = new Set([
  'chart:rc-line',
  'chart:rc-bar',
  'chart:rc-area',
  'chart:rc-x-axis',
  'chart:rc-y-axis',
  'chart:rc-tooltip',
  'chart:rc-legend',
  'chart:rc-grid'
])

/** Walks a page tree to check Vega-Lite static specs on `chart:vega` nodes. */
function checkVegaNode(node: ICodegenPageNode, pagePath: string, payload: IPartCheckPayload): void {
  if (node.part === 'chart:vega' && node.props?.spec && typeof node.props.spec === 'object') {
    /** Static spec object. */
    const spec = node.props.spec as Record<string, unknown>
    /** Whether at least one renderable Vega-Lite key is present. */
    const valid = VEGA_SPEC_KEYS.some((k) => k in spec)
    if (!valid) {
      payload.findings.push({
        level: 'error',
        path: pagePath,
        message: `node "${node.id}": chart:vega spec must declare one of ${VEGA_SPEC_KEYS.join(', ')}`
      })
    }
  }
  for (const child of node.children ?? []) checkVegaNode(child, pagePath, payload)
}

/** Walks a page tree to ensure Recharts child parts are nested inside `chart:recharts`. */
function checkRechartsNode(
  node: ICodegenPageNode,
  insideRecharts: boolean,
  pagePath: string,
  payload: IPartCheckPayload
): void {
  if (RECHARTS_CHILD_PARTS.has(node.part) && !insideRecharts) {
    payload.findings.push({
      level: 'error',
      path: pagePath,
      message: `node "${node.id}": "${node.part}" must be placed inside a "chart:recharts" container`
    })
  }
  /** Whether children are inside a Recharts chart container. */
  const nextInside = insideRecharts || node.part === 'chart:recharts'
  for (const child of node.children ?? []) checkRechartsNode(child, nextInside, pagePath, payload)
}

/** Creates a configurable ECharts plugin (`chart:echarts`). */
export function echartsCodegenPlugin(options: IEchartsCodegenPluginOptions = {}): IPartHostPlugin {
  /** Resolved module specifier. */
  const moduleSpecifier = options.moduleSpecifier ?? '@migaia/part-plugin-chart/echarts'
  return definePartLibraryPlugin({
    name: 'part-chart-echarts',
    definitions: [
      {
        id: 'chart:echarts',
        kind: 'part',
        moduleSpecifier,
        config: {
          kind: 'part',
          library: 'chart',
          component: 'EChartsPart',
          props: {
            option: 'object',
            data: 'any',
            renderer: { type: 'string', options: ['canvas', 'svg'] },
            height: 'number'
          },
          events: ['select']
        }
      }
    ]
  })
}

/** Creates a configurable Lightweight Charts financial chart plugin (`chart:lightweight`). */
export function lightweightCodegenPlugin(
  options: ILightweightCodegenPluginOptions = {}
): IPartHostPlugin {
  /** Resolved module specifier. */
  const moduleSpecifier = options.moduleSpecifier ?? '@migaia/part-plugin-chart/lightweight'
  return definePartLibraryPlugin({
    name: 'part-chart-lightweight',
    definitions: [
      {
        id: 'chart:lightweight',
        kind: 'part',
        moduleSpecifier,
        config: {
          kind: 'part',
          library: 'chart',
          component: 'FinancialChartPart',
          props: {
            series: 'array',
            data: 'any',
            options: 'object',
            height: 'number',
            range: 'object'
          },
          events: ['crosshairMove', 'visibleRangeChange']
        }
      }
    ]
  })
}

/** Creates a configurable Vega-Lite chart plugin (`chart:vega`) with `check` pipeline validation. */
export function vegaCodegenPlugin(options: IVegaCodegenPluginOptions = {}): IPartHostPlugin {
  /** Resolved module specifier. */
  const moduleSpecifier = options.moduleSpecifier ?? '@migaia/part-plugin-chart/vega'
  /** Whether static Vega-Lite spec validation runs on `check`. */
  const strictSpec = options.strictSpec ?? true
  return definePartLibraryPlugin({
    name: 'part-chart-vega',
    definitions: [
      {
        id: 'chart:vega',
        kind: 'part',
        moduleSpecifier,
        config: {
          kind: 'part',
          library: 'chart',
          component: 'VegaPart',
          props: { spec: 'object', data: 'array', height: 'number' },
          events: ['select']
        }
      }
    ],
    ...(strictSpec
      ? {
          onCheck(payload: IPartCheckPayload) {
            for (const page of payload.project.pages) checkVegaNode(page.root, page.path, payload)
          }
        }
      : {})
  })
}

/** Creates a configurable Recharts plugin (`chart:recharts` + child series/axis parts). */
export function rechartsCodegenPlugin(
  options: IRechartsCodegenPluginOptions = {}
): IPartHostPlugin {
  /** Resolved module specifier. */
  const moduleSpecifier = options.moduleSpecifier ?? '@migaia/part-plugin-chart/recharts'
  /** Whether parent-container nesting validation runs on `check`. */
  const strictParent = options.strictParent ?? true
  return definePartLibraryPlugin({
    name: 'part-chart-recharts',
    definitions: [
      {
        id: 'chart:recharts',
        kind: 'part',
        moduleSpecifier,
        config: {
          kind: 'part',
          library: 'chart',
          component: 'RechartsContainerPart',
          container: true,
          props: {
            kind: { type: 'string', options: ['line', 'bar', 'area', 'composed'] },
            data: 'array',
            height: 'number'
          },
          events: ['select']
        }
      },
      {
        id: 'chart:rc-line',
        kind: 'part',
        moduleSpecifier,
        config: {
          kind: 'part',
          library: 'chart',
          component: 'RcLinePart',
          props: { dataKey: 'string', stroke: 'string' },
          events: []
        }
      },
      {
        id: 'chart:rc-bar',
        kind: 'part',
        moduleSpecifier,
        config: {
          kind: 'part',
          library: 'chart',
          component: 'RcBarPart',
          props: { dataKey: 'string', fill: 'string' },
          events: []
        }
      },
      {
        id: 'chart:rc-area',
        kind: 'part',
        moduleSpecifier,
        config: {
          kind: 'part',
          library: 'chart',
          component: 'RcAreaPart',
          props: { dataKey: 'string', stroke: 'string', fill: 'string' },
          events: []
        }
      },
      {
        id: 'chart:rc-x-axis',
        kind: 'part',
        moduleSpecifier,
        config: {
          kind: 'part',
          library: 'chart',
          component: 'RcXAxisPart',
          props: { dataKey: 'string' },
          events: []
        }
      },
      {
        id: 'chart:rc-y-axis',
        kind: 'part',
        moduleSpecifier,
        config: { kind: 'part', library: 'chart', component: 'RcYAxisPart', props: {}, events: [] }
      },
      {
        id: 'chart:rc-tooltip',
        kind: 'part',
        moduleSpecifier,
        config: {
          kind: 'part',
          library: 'chart',
          component: 'RcTooltipPart',
          props: {},
          events: []
        }
      },
      {
        id: 'chart:rc-legend',
        kind: 'part',
        moduleSpecifier,
        config: { kind: 'part', library: 'chart', component: 'RcLegendPart', props: {}, events: [] }
      },
      {
        id: 'chart:rc-grid',
        kind: 'part',
        moduleSpecifier,
        config: {
          kind: 'part',
          library: 'chart',
          component: 'RcGridPart',
          props: { strokeDasharray: 'string' },
          events: []
        }
      }
    ],
    ...(strictParent
      ? {
          onCheck(payload: IPartCheckPayload) {
            for (const page of payload.project.pages)
              checkRechartsNode(page.root, false, page.path, payload)
          }
        }
      : {})
  })
}

/** Creates the configurable bundle of all four chart plugins (ECharts, Lightweight, Vega, Recharts). */
export function chartCodegenPlugins(
  options: IChartBundlePluginOptions = {}
): readonly IPartHostPlugin[] {
  /** Enabled chart plugin instances. */
  const list: IPartHostPlugin[] = []
  if (options.echarts !== false) {
    list.push(echartsCodegenPlugin(typeof options.echarts === 'object' ? options.echarts : {}))
  }
  if (options.lightweight !== false) {
    list.push(
      lightweightCodegenPlugin(typeof options.lightweight === 'object' ? options.lightweight : {})
    )
  }
  if (options.vega !== false) {
    list.push(vegaCodegenPlugin(typeof options.vega === 'object' ? options.vega : {}))
  }
  if (options.recharts !== false) {
    list.push(rechartsCodegenPlugin(typeof options.recharts === 'object' ? options.recharts : {}))
  }
  return list
}
