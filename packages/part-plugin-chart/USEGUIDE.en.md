# `@migaia/part-plugin-chart` guide

[中文](./USEGUIDE.md)

See the [README](./README.en.md) for what the package is. Chart parts are React components and need `@migaia/part-plugin-dom` and `@migaia/part-plugin-react`; `react`, `react-dom` 19.x and each chart library are peer dependencies.

## Find by scenario

| Your problem | What to write | Section |
|---|---|---|
| Bar, line, pie and other common charts | `echartsPlugin`, `echarts@1` | [ECharts](#echarts) |
| Describe a chart with a declarative grammar | `vegaPlugin`, `vega-lite@1` | [Vega-Lite](#vega-lite) |
| Candlesticks, volume, multi-pane market charts | `financialChartPlugin`, `financial-chart@1` | [Financial charts](#financial-charts) |
| Compose axes, series and legend as child nodes | `rechartsPlugin`, `rc-chart@1` | [Recharts](#recharts) |
| Chart colours follow a dark theme switch | CSS variables, `refreshCharts` | [Theme](#theme) |
| Do something when a chart item is clicked | `select` and other events | [Events](#events) |
| Draw with uPlot or another library | `useChart`, `ChartServices`, `chartPluginBase` | [Wiring another chart library with the helpers](#wiring-another-chart-library-with-the-helpers) |

## Install and loading

Every chart plugin has one option, `load`: a function returning the chart library module. It is called once when the first chart of that kind mounts (once per plugin generation), and all charts of that kind share the result. With the `import()` inside `load`, the bundler splits the library into its own chunk and the initial page does not load it.

Put the plugin in the project's `plugins`. `load` is a function and may also be given in host config or project parameters; the three places override in the order "host config ← factory parameters ← project parameters":

```ts
// Given in host config: the project file lists just echartsPlugin()
const host = await createPartHost({
  config: { 'chart-echarts': { load: loadEcharts } },
  plugins: [domPlugin(), reactPlugin(), project.plugin()]
})
```

Without `load` the plugin still installs, and the first chart to mount reports `CHART_FAILED`.

## ECharts

```ts
import { echartsPlugin, type IEchartsLike } from '@migaia/part-plugin-chart/echarts'

/** Registers only the modules in use; much smaller than the whole `echarts` package. */
async function loadEcharts(): Promise<IEchartsLike> {
  const [core, charts, components, renderers] = await Promise.all([
    import('echarts/core'),
    import('echarts/charts'),
    import('echarts/components'),
    import('echarts/renderers')
  ])
  core.use([
    charts.BarChart,
    charts.LineChart,
    components.GridComponent,
    components.DatasetComponent,
    components.TooltipComponent,
    renderers.CanvasRenderer
  ])
  return core as unknown as IEchartsLike
}

defineProject({ name: 'dashboard', plugins: [echartsPlugin({ load: loadEcharts })] })
```

Props of `echarts@1`:

| Prop | Meaning |
|---|---|
| `option` | The ECharts option object, handed to `setOption` as is |
| `data` | Row array merged into `option.dataset.source`; suits a `$state` binding |
| `renderer` | `'canvas'` (default) or `'svg'`; applies at creation only |
| `height` | Height, 320 pixels by default; the width fills the container |

Prop changes update with `setOption(option, { notMerge: false })` without rebuilding the instance. Where the option sets no colour, `palette` (else `primary`) becomes `option.color`, `text` the text colour, `muted` the axis label colour, `grid` the axis and split line colour, and `background` the background colour.

## Vega-Lite

```ts
import { vegaPlugin, type IVegaEmbedLike } from '@migaia/part-plugin-chart/vega'

vegaPlugin({ load: () => import('vega-embed').then((module) => module.default as unknown as IVegaEmbedLike) })
```

```json5
{
  tag: 'vega-lite@1',
  id: 'trend',
  facets: {
    props: {
      spec: { mark: 'line', encoding: { x: { field: 'day', type: 'temporal' }, y: { field: 'amount', type: 'quantitative' } } },
      data: { $state: 'page.trend' },
    },
  },
}
```

`data` is the dataset named `table`, so the `spec` needs no `data` of its own. When only `data` changes the dataset is replaced in place; a change of `spec` or theme rebuilds the view. The `chart.vega-spec` rule requires a literal `spec` to contain one of `mark`, `layer`, `concat`, `hconcat`, `vconcat`, `facet`, `repeat`, `spec`. The theme becomes a Vega `config` (category colours, mark colour, axis label and grid colours, background, title colour); values in `spec.config` win.

## Financial charts

```ts
import { financialChartPlugin, type ILightweightLike } from '@migaia/part-plugin-chart/lightweight'

financialChartPlugin({ load: () => import('lightweight-charts') as unknown as Promise<ILightweightLike> })
```

```json5
{
  tag: 'financial-chart@1',
  id: 'quote',
  facets: {
    props: {
      series: [
        { id: 'price', kind: 'candlestick' },
        { id: 'volume', kind: 'histogram', pane: 1 },
      ],
      data: { $state: 'page.quote' }, // { price: [{ time, open, high, low, close }], volume: [{ time, value }] }
      crosshair: 'magnet',
    },
    events: { range: { handler: 'quote.load-more@1' } },
  },
}
```

- A series `kind` is one of `candlestick`, `bar`, `line`, `area`, `histogram`; `pane` puts the series in that pane; series without `color` take the theme `palette` in order.
- `data` gives a row array per series id. Each series' rows must be strictly increasing in `time`: the plugin checks once, linearly, and does not sort for you. A violation reports `CHART_DATA_INVALID`, that series is cleared and the others are drawn.
- Updating an existing series only replaces its data; adding or removing series only adds or removes those series.
- The `crosshair` event's `detail` is `{ time, prices }` (prices by series id); `range` carries the visible time range `{ from, to }`, useful for loading more data when the user scrolls to an edge.

## Recharts

```ts
import { rechartsPlugin, type IRechartsLike } from '@migaia/part-plugin-chart/recharts'

rechartsPlugin({ load: () => import('recharts') as unknown as Promise<IRechartsLike> })
```

Recharts composition is expressed with child nodes in the blueprint:

```json5
{
  tag: 'rc-chart@1',
  id: 'mix',
  facets: { props: { kind: 'composed', data: { $state: 'page.monthly' }, height: 300 } },
  children: [
    { tag: 'rc-grid@1', id: 'grid', facets: { props: { strokeDasharray: '3 3' } } },
    { tag: 'rc-x-axis@1', id: 'x', facets: { props: { dataKey: 'month' } } },
    { tag: 'rc-y-axis@1', id: 'y' },
    { tag: 'rc-bar@1', id: 'orders', facets: { props: { dataKey: 'orders', name: 'Orders' } } },
    { tag: 'rc-line@1', id: 'revenue', facets: { props: { dataKey: 'revenue', name: 'Revenue' } } },
    { tag: 'rc-tooltip@1', id: 'tip' },
    { tag: 'rc-legend@1', id: 'legend' },
  ],
}
```

The container `kind` is one of `line`, `bar`, `area`, `composed`. The child parts `rc-line`, `rc-bar`, `rc-area`, `rc-x-axis`, `rc-y-axis`, `rc-tooltip`, `rc-legend`, `rc-grid` take the common props of the Recharts components of the same name. The `chart.recharts-parent` rule requires child parts to sit directly under `rc-chart@1`. Series without `stroke`/`fill` take the `palette` in order, axis text uses `muted` and grid lines use `grid`. The container follows its size with `ResponsiveContainer`.

## Theme

```css
:root {
  --chart-primary: #2563eb;
  --chart-palette: #2563eb, #16a34a, #f59e0b, rgb(220 38 38);
  --chart-text: #1f2937;
  --chart-muted: #6b7280;
  --chart-background: transparent;
  --chart-grid: #e5e7eb;
}
```

A chart reads the computed values of these variables when it is created. After switching themes (for example by changing a class on the root element), call `refreshCharts(host)` once and every chart of that host reads them again and updates:

```ts
import { refreshCharts } from '@migaia/part-plugin-chart'

document.documentElement.classList.toggle('dark')
refreshCharts(host)
```

`readChartTheme(element)` returns the current `IChartTheme`; keys of missing variables are `undefined`. `paletteOf(theme)` returns `palette`, else `[primary]`.

## Events

Chart parts declare their component events in the descriptor, and blueprints subscribe with `facets.events` like for any other part:

| Part | Event | `detail` |
|---|---|---|
| `echarts@1` | `select` (click on an item of a series) | `{ series, index, value }` |
| `vega-lite@1` | `select` | `{ series, index, value }` |
| `financial-chart@1` | `crosshair`, `range` | `{ time, prices }`, `{ from, to }` |

## Wiring another chart library with the helpers

The main-entry helpers are the same set the four built-in plugins use. Wiring a new library takes three things: an object describing how to drive the library (`IChartSpec`), a React component that calls `useChart`, and a plugin factory that puts the part, the component and the shared Features together. Here is a complete uPlot part:

```tsx
// src/parts/uplot.tsx
import { definePart, definePartPluginFactory, type IPartPluginBody } from '@migaia/part-host'
import {
  ChartServices,
  OPEN_SCHEMA,
  chartPluginBase,
  chartStatusView,
  paletteOf,
  useChart,
  type IChartSpec,
  type IChartTheme
} from '@migaia/part-plugin-chart'
import { bindReactComponent } from '@migaia/part-plugin-react'
import { useState, type ReactNode, type Ref } from 'react'
import type uPlot from 'uplot'
import 'uplot/dist/uPlot.min.css'

/** Default export of the uPlot module (its constructor). */
type IUplotModule = typeof uPlot

/** Props of `uplot@1`: the first `data` entry holds x values, each later entry one series. */
type IUplotProps = {
  readonly ref?: Ref<HTMLDivElement>
  readonly series?: readonly string[]
  readonly data?: uPlot.AlignedData
  readonly height?: number
}

/** Chart of one node: library, element, current instance and the theme it was built with. */
type IUplotState = {
  readonly UPlot: IUplotModule
  readonly element: HTMLElement
  plot: uPlot
  theme: string
}

/** Part descriptor: editors and doctor learn its props from the JSON Schema. */
export const uplotPart = definePart({
  id: 'uplot@1',
  title: 'uPlot chart',
  props: OPEN_SCHEMA,
  propsJsonSchema: {
    type: 'object',
    properties: {
      series: { type: 'array', items: { type: 'string' } },
      data: { type: 'array', description: 'x values, then one array per series' },
      height: { type: 'number' }
    },
    required: ['data']
  }
})

/** uPlot options from props and theme. */
function uplotOptions(props: IUplotProps, theme: IChartTheme, width: number): uPlot.Options {
  const palette = paletteOf(theme)
  const axis = { stroke: theme.muted, grid: { stroke: theme.grid } }
  return {
    width,
    height: props.height ?? 240,
    series: [
      {},
      ...(props.series ?? []).map((label, index) => ({
        label,
        stroke: palette[index % Math.max(palette.length, 1)] ?? 'currentColor'
      }))
    ],
    axes: [axis, axis]
  }
}

/** Creates one uPlot instance. */
function buildPlot(UPlot: IUplotModule, element: HTMLElement, props: IUplotProps, theme: IChartTheme): uPlot {
  return new UPlot(uplotOptions(props, theme, element.clientWidth), props.data ?? [[]], element)
}

/** How to drive uPlot: create, update, follow size, release. */
class UplotSpec implements IChartSpec<IUplotModule, IUplotState, IUplotProps> {
  readonly part = 'uplot@1'

  create(UPlot: IUplotModule, element: HTMLElement, props: IUplotProps, theme: IChartTheme): IUplotState {
    return { UPlot, element, plot: buildPlot(UPlot, element, props, theme), theme: JSON.stringify(theme) }
  }

  /** Data-only changes swap the data in place; series, height or theme changes rebuild (uPlot cannot recolour series). */
  update(state: IUplotState, props: IUplotProps, theme: IChartTheme, previous: IUplotProps): void {
    const themeKey = JSON.stringify(theme)
    if (themeKey === state.theme && props.series === previous.series && props.height === previous.height) {
      state.plot.setData(props.data ?? [[]])
      return
    }
    state.plot.destroy()
    state.plot = buildPlot(state.UPlot, state.element, props, theme)
    state.theme = themeKey
  }

  resize(state: IUplotState, size: { readonly width: number; readonly height: number }): void {
    state.plot.setSize({ width: size.width, height: state.plot.height })
  }

  dispose(state: IUplotState): void {
    state.plot.destroy()
  }
}

/** The driver shared by every `uplot@1` node. */
const UPLOT_SPEC = new UplotSpec()

/** Component: `useChart` loads the library, creates the instance, follows size and releases it. */
function UplotView(props: IUplotProps & { readonly services: ChartServices<IUplotModule> }): ReactNode {
  const [element, setElement] = useState<HTMLDivElement | null>(null)
  const { status } = useChart(element, props.services, UPLOT_SPEC, props)
  return chartStatusView(
    status,
    props.ref,
    <div ref={setElement} data-chart="uplot" style={{ width: '100%', height: props.height ?? 240 }} />
  )
}

/** Options of the uPlot plugin. */
type IUplotPluginOptions = { readonly load: () => IUplotModule | Promise<IUplotModule> }

/** Plugin content: the part, its binding, and the shared Features for size and errors. */
function uplotBody(options: IUplotPluginOptions): IPartPluginBody {
  const services = new ChartServices<IUplotModule>(options.load)
  return {
    parts: [uplotPart],
    implementations: [
      bindReactComponent(uplotPart, (props: IUplotProps) => <UplotView {...props} services={services} />)
    ],
    ...chartPluginBase(services as ChartServices<unknown>)
  }
}

/** uPlot plugin factory (config key `chart-uplot`); by default it loads `uplot` on first mount. */
export const uplotPlugin = definePartPluginFactory<'chart-uplot', IUplotPluginOptions>({
  name: 'chart-uplot',
  defaults: { load: () => import('uplot').then((module) => module.default) },
  setup: uplotBody
})
```

Put `uplotPlugin()` in the project's `plugins` and blueprints can write `{ tag: 'uplot@1', facets: { props: { series: ['Orders'], data: { $state: 'page.series' } } } }`. Who does what:

- `ChartServices` keeps `load`, makes sure each plugin generation loads the library once (after a failed load the next chart mount retries), and handles the size subscription and error reports.
- `chartPluginBase(services)` adds the two Features the plugin depends on (the dom `events` and the host's diagnostics channel) and the install step that hands them to `services`.
- `useChart(element, services, spec, props)` loads the library once the element exists and calls `spec.create`; it calls `spec.update` when the props change under a shallow comparison, and also on `refreshCharts(host)` (same props, new theme); it calls `spec.resize` on size changes and `spec.dispose` on unmount. Hand the returned `status` to `chartStatusView` to show the loading and failed states.
- Errors thrown by `create` and `update` are caught and reported as `CHART_FAILED`, affecting only that node.
- The last argument of `create` and `update` is an `IChartContext`. When the library renders asynchronously after `create` returns (vega-embed, for example), call `context.fail(error)` on a render failure to report `CHART_FAILED` and show the failed state, and `context.ready()` when a later render succeeds.
- Spread `CHART_RESOURCE` into the part definition and `data` may be a `$resource` binding: while loading, when empty and on error the node shows its `loading`, `empty` and `error` slots. In the component, `withChartData(props)` replaces the resource snapshot with its rows. Use `CHART_OPTIONS_SCHEMA` as the factory `schema` so a plugin without `load` is rejected at install.

## Error codes

Source `part.chart`:

- `CHART_FAILED`: the library failed to load, or creating or updating an instance threw. Reported once through the host's `onError` with the original error on `cause`; that node enters the `failed` state.
- `CHART_DATA_INVALID`: a financial chart series has rows that are not strictly increasing in `time`. Sort the rows at the data source.

## Build and verify

Tests run in real Chromium (vitest browser mode) and load the four chart libraries.

```bash
pnpm --filter @migaia/part-plugin-chart run fmt
pnpm --filter @migaia/part-plugin-chart run lint
pnpm --filter @migaia/part-plugin-chart run typecheck
pnpm --filter @migaia/part-plugin-chart run test
```
