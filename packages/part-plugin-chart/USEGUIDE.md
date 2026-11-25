# `@migaia/part-plugin-chart` 使用手册

[English](./USEGUIDE.en.md)

包的定位见 [README](./README.md)。图表部件都是 React 组件，需要 `@migaia/part-plugin-dom` 与 `@migaia/part-plugin-react`；`react`、`react-dom` 19.x 和各图表库是 peer 依赖。

## 按场景查找

| 你遇到的问题 | 写法 | 看这一节 |
|---|---|---|
| 画柱状图、折线图、饼图等常见图表 | `echartsPlugin`、`echarts@1` | [ECharts](#echarts) |
| 用声明式语法描述图表 | `vegaPlugin`、`vega-lite@1` | [Vega-Lite](#vega-lite) |
| K 线、成交量、多窗格行情图 | `financialChartPlugin`、`financial-chart@1` | [金融图表](#金融图表) |
| 在蓝图里用子节点组合坐标轴、系列和图例 | `rechartsPlugin`、`rc-chart@1` | [Recharts](#recharts) |
| 切换深色主题后图表颜色跟着变 | CSS 变量、`refreshCharts` | [主题](#主题) |
| 点击图表某一项时做事 | `select` 等事件 | [事件](#事件) |
| 用 uPlot 或其他库画图 | `useChart`、`ChartServices`、`chartPluginBase` | [用辅助接入其他图表库](#用辅助接入其他图表库) |

## 安装与加载

每个图表插件都只有一个选项 `load`：返回图表库模块的函数。它在第一个该类图表挂载时调用一次（每一代插件一次），之后所有同类图表共用加载结果。把 `import()` 写在 `load` 里，打包器就会把图表库拆成单独的块，首屏不加载它。

插件放进项目的 `plugins`。`load` 是函数，也可以写在宿主级配置或项目参数里，三处按“宿主级 ← 工厂参数 ← 项目参数”的顺序覆盖：

```ts
// 写在宿主级配置：项目文件里只写 echartsPlugin()
const host = await createPartHost({
  config: { 'chart-echarts': { load: loadEcharts } },
  plugins: [domPlugin(), reactPlugin(), project.plugin()]
})
```

`load` 没有给出时插件照常安装，第一个图表挂载时报告 `CHART_FAILED`。

## ECharts

```ts
import { echartsPlugin, type IEchartsLike } from '@migaia/part-plugin-chart/echarts'

/** 只注册用到的模块，比整包 `echarts` 小得多。 */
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

`echarts@1` 的属性：

| 属性 | 说明 |
|---|---|
| `option` | ECharts 的 option 对象，原样交给 `setOption` |
| `data` | 行数组，合并为 `option.dataset.source`，适合绑定 `$state` |
| `renderer` | `'canvas'`（默认）或 `'svg'`，只在创建时生效 |
| `height` | 高度，默认 320 像素；宽度占满容器 |

属性变化时用 `setOption(option, { notMerge: false })` 增量更新，不重建实例。没有显式写颜色时，`palette`（没有时用 `primary`）成为 `option.color`，`text` 成为文字颜色，`muted` 成为坐标轴标签颜色，`grid` 成为坐标轴线和分隔线颜色，`background` 成为背景色。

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

`data` 是名为 `table` 的数据集，`spec` 里不用再写 `data`。只有 `data` 变化时就地替换数据集；`spec` 或主题变化时重建视图。规则 `chart.vega-spec` 要求字面量 `spec` 含 `mark`、`layer`、`concat`、`hconcat`、`vconcat`、`facet`、`repeat`、`spec` 之一。主题生成 Vega 的 `config`（类别色、标记色、坐标轴标签与网格色、背景、标题色），`spec.config` 里写出的值优先。

## 金融图表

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

- `series` 的 `kind` 是 `candlestick`、`bar`、`line`、`area`、`histogram` 之一；`pane` 把系列放进第几个窗格；没写 `color` 的系列按顺序取主题的 `palette`。
- `data` 按系列 id 给出行数组。每个系列的行必须按 `time` 严格递增：插件只做一次线性检查，不替你排序；不满足时报告 `CHART_DATA_INVALID`，这个系列清空，其他系列照常。
- 已有系列更新时只换数据；增删系列时只增删对应系列。
- 事件 `crosshair` 的 `detail` 是 `{ time, prices }`（按系列 id 的价格），`range` 的 `detail` 是可见时间范围 `{ from, to }`，适合滚动到边缘时加载更多数据。

## Recharts

```ts
import { rechartsPlugin, type IRechartsLike } from '@migaia/part-plugin-chart/recharts'

rechartsPlugin({ load: () => import('recharts') as unknown as Promise<IRechartsLike> })
```

Recharts 的组合写法在蓝图里用子节点表达：

```json5
{
  tag: 'rc-chart@1',
  id: 'mix',
  facets: { props: { kind: 'composed', data: { $state: 'page.monthly' }, height: 300 } },
  children: [
    { tag: 'rc-grid@1', id: 'grid', facets: { props: { strokeDasharray: '3 3' } } },
    { tag: 'rc-x-axis@1', id: 'x', facets: { props: { dataKey: 'month' } } },
    { tag: 'rc-y-axis@1', id: 'y' },
    { tag: 'rc-bar@1', id: 'orders', facets: { props: { dataKey: 'orders', name: '订单' } } },
    { tag: 'rc-line@1', id: 'revenue', facets: { props: { dataKey: 'revenue', name: '收入' } } },
    { tag: 'rc-tooltip@1', id: 'tip' },
    { tag: 'rc-legend@1', id: 'legend' },
  ],
}
```

容器的 `kind` 是 `line`、`bar`、`area`、`composed` 之一；子部件 `rc-line`、`rc-bar`、`rc-area`、`rc-x-axis`、`rc-y-axis`、`rc-tooltip`、`rc-legend`、`rc-grid` 的属性对应同名 Recharts 组件的常用属性。规则 `chart.recharts-parent` 要求子部件直接放在 `rc-chart@1` 下面。没写 `stroke`/`fill` 的系列按出现顺序取 `palette`，坐标轴文字用 `muted`，网格线用 `grid`。容器用 `ResponsiveContainer` 跟随尺寸。

## 主题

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

图表在创建时读取一次这些变量的计算值。切换主题（例如改了根元素的 class）后，调用一次 `refreshCharts(host)`，当前宿主的所有图表都会重新读取并更新：

```ts
import { refreshCharts } from '@migaia/part-plugin-chart'

document.documentElement.classList.toggle('dark')
refreshCharts(host)
```

`readChartTheme(element)` 返回当前的 `IChartTheme`，缺少的变量对应的键为 `undefined`；`paletteOf(theme)` 返回 `palette`，没有时返回 `[primary]`。

## 事件

图表部件把组件事件声明在描述里，蓝图用 `facets.events` 订阅，和其他部件一样：

| 部件 | 事件 | `detail` |
|---|---|---|
| `echarts@1` | `select`（点击系列中的一项） | `{ series, index, value }` |
| `vega-lite@1` | `select` | `{ series, index, value }` |
| `financial-chart@1` | `crosshair`、`range` | `{ time, prices }`、`{ from, to }` |

## 用辅助接入其他图表库

主入口的辅助就是四个内置插件自己用的那一套。接一个新库要写三样东西：一个描述“怎样驱动这个库”的对象（`IChartSpec`），一个用 `useChart` 的 React 组件，以及一个把部件、组件和共用 Feature 装在一起的插件工厂。下面是一个完整的 uPlot 部件：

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

/** uPlot 模块的默认导出（构造函数）。 */
type IUplotModule = typeof uPlot

/** `uplot@1` 的属性：`data` 第一项是 x 值，之后每项是一条系列。 */
type IUplotProps = {
  readonly ref?: Ref<HTMLDivElement>
  readonly series?: readonly string[]
  readonly data?: uPlot.AlignedData
  readonly height?: number
}

/** 一个节点的图表：库、元素、当前实例和创建实例时用的主题。 */
type IUplotState = {
  readonly UPlot: IUplotModule
  readonly element: HTMLElement
  plot: uPlot
  theme: string
}

/** 部件描述：编辑器和 doctor 按 JSON Schema 认识它的属性。 */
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

/** 由属性和主题生成 uPlot 选项。 */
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

/** 新建一个 uPlot 实例。 */
function buildPlot(UPlot: IUplotModule, element: HTMLElement, props: IUplotProps, theme: IChartTheme): uPlot {
  return new UPlot(uplotOptions(props, theme, element.clientWidth), props.data ?? [[]], element)
}

/** 怎样驱动 uPlot：创建、更新、跟随尺寸、释放。 */
class UplotSpec implements IChartSpec<IUplotModule, IUplotState, IUplotProps> {
  readonly part = 'uplot@1'

  create(UPlot: IUplotModule, element: HTMLElement, props: IUplotProps, theme: IChartTheme): IUplotState {
    return { UPlot, element, plot: buildPlot(UPlot, element, props, theme), theme: JSON.stringify(theme) }
  }

  /** 只有数据变化时就地换数据；系列、高度或主题变化时重建（uPlot 不能改已有系列的颜色）。 */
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

/** 所有 `uplot@1` 节点共用的驱动对象。 */
const UPLOT_SPEC = new UplotSpec()

/** 组件：`useChart` 负责加载库、创建实例、跟随尺寸和释放。 */
function UplotView(props: IUplotProps & { readonly services: ChartServices<IUplotModule> }): ReactNode {
  const [element, setElement] = useState<HTMLDivElement | null>(null)
  const { status } = useChart(element, props.services, UPLOT_SPEC, props)
  return chartStatusView(
    status,
    props.ref,
    <div ref={setElement} data-chart="uplot" style={{ width: '100%', height: props.height ?? 240 }} />
  )
}

/** uPlot 插件的选项。 */
type IUplotPluginOptions = { readonly load: () => IUplotModule | Promise<IUplotModule> }

/** 插件内容：部件、绑定，以及尺寸和报错所需的共用 Feature。 */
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

/** uPlot 插件工厂（配置键 `chart-uplot`）；默认在第一次挂载时加载 `uplot`。 */
export const uplotPlugin = definePartPluginFactory<'chart-uplot', IUplotPluginOptions>({
  name: 'chart-uplot',
  defaults: { load: () => import('uplot').then((module) => module.default) },
  setup: uplotBody
})
```

把 `uplotPlugin()` 放进项目的 `plugins`，蓝图就能写 `{ tag: 'uplot@1', facets: { props: { series: ['订单'], data: { $state: 'page.series' } } } }`。这里各部分的分工：

- `ChartServices` 保存 `load`，保证每一代插件只加载一次库（加载失败后，下一个图表挂载时会重试），并负责尺寸订阅和报错。
- `chartPluginBase(services)` 给插件加上它依赖的两个 Feature（dom 的 `events`、宿主的诊断通道）和安装步骤，把它们交给 `services`。
- `useChart(element, services, spec, props)` 在元素出现后加载库并调用 `spec.create`；属性浅比较有变化时调用 `spec.update`；`refreshCharts(host)` 时也调用 `spec.update`（属性不变、主题变了）；尺寸变化时调用 `spec.resize`；卸载时调用 `spec.dispose`。返回的 `status` 交给 `chartStatusView` 显示加载与失败状态。
- `create`、`update` 抛出的错误都被捕获，报告为 `CHART_FAILED`，只影响这一个节点。
- `create`、`update` 的最后一个参数是 `IChartContext`。库在 `create` 返回之后才异步渲染（例如 vega-embed）时，渲染失败调用 `context.fail(error)` 报告 `CHART_FAILED` 并显示失败状态，之后重新渲染成功时调用 `context.ready()`。
- 部件定义里展开 `CHART_RESOURCE`，`data` 就可以写成 `$resource` 绑定，加载中、空、出错时显示节点的 `loading`、`empty`、`error` 插槽；组件里用 `withChartData(props)` 把资源快照换成行数据。工厂的 `schema` 用 `CHART_OPTIONS_SCHEMA`，缺少 `load` 时安装即被拒。

## 错误码

source 为 `part.chart`：

- `CHART_FAILED`：库加载失败，或创建、更新实例时抛错。经宿主 `onError` 报告一次，原错误在 `cause`；该节点进入 `failed` 状态。
- `CHART_DATA_INVALID`：金融图表某个系列的行不是按 `time` 严格递增。在数据源处排序后再交给图表。

## 构建与验证

测试在真实 Chromium 中运行（vitest 浏览器模式），会加载四个图表库。

```bash
pnpm --filter @migaia/part-plugin-chart run fmt
pnpm --filter @migaia/part-plugin-chart run lint
pnpm --filter @migaia/part-plugin-chart run typecheck
pnpm --filter @migaia/part-plugin-chart run test
```
