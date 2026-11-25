# @migaia/part-plugin-chart

[English](./README.en.md) · [使用手册](./USEGUIDE.md)

part 宿主的图表部件。每个图表库是一个独立的插件，从各自的子入口导入；主入口不含任何图表库，只放这些插件共用的辅助代码，项目要接别的图表库时也用这些辅助写自己的部件。

| 子入口 | 插件（配置键） | 部件 | 需要安装的库 |
|---|---|---|---|
| `@migaia/part-plugin-chart/echarts` | `echartsPlugin`（`chart-echarts`） | `echarts@1` | `echarts` |
| `@migaia/part-plugin-chart/vega` | `vegaPlugin`（`chart-vega`） | `vega-lite@1` | `vega`、`vega-lite`、`vega-embed` |
| `@migaia/part-plugin-chart/lightweight` | `financialChartPlugin`（`chart-financial`） | `financial-chart@1` | `lightweight-charts` |
| `@migaia/part-plugin-chart/recharts` | `rechartsPlugin`（`chart-recharts`） | `rc-chart@1` 与 8 个子部件 | `recharts` |
| `@migaia/part-plugin-chart` | 无 | 无 | 无（辅助：`useChart`、`readChartTheme`、`refreshCharts` 等） |

图表库都是可选的 peer 依赖：只装用得到的那几个。没装的库对应的插件不在项目里，它的部件就不在目录中，蓝图用到时 doctor 和宿主装载都以 `catalog.id-exists` 报错，而不是运行时才失败。

## 从这里开始

图表插件往目录里提交部件，所以放在项目里。`load` 只在第一个图表挂载时调用，图表库因此不进首屏代码，CLI 读取项目时也不会加载它：

```ts
// partom.config.ts
import { defineProject } from '@migaia/part-host'
import { echartsPlugin, type IEchartsLike } from '@migaia/part-plugin-chart/echarts'

export default defineProject({
  name: 'dashboard',
  plugins: [
    echartsPlugin({ load: () => import('echarts') as unknown as Promise<IEchartsLike> }),
    dashboardPlugin
  ],
  partom: { blueprints: ['src/blueprints/*.blueprint.json5'] }
})
```

入口不变：

```ts
const host = await createPartHost({
  plugins: [domPlugin(), reactPlugin(), project.plugin(), remotePlugin(remoteOptions)]
})
await host.ready()
host.mount(document.getElementById('app'), 'dashboard')
```

蓝图里直接写图表节点，数据可以是字面量，也可以绑定状态：

```json5
{
  tag: 'echarts@1',
  id: 'sales',
  facets: {
    props: {
      option: { xAxis: { type: 'category' }, yAxis: {}, series: [{ type: 'bar' }] },
      data: { $state: 'page.sales' },
      height: 280,
    },
    events: { select: { handler: 'sales.drill-down@1' } },
  },
}
```

## 共同行为

- **尺寸：** 图表经 dom 插件的 `resize` 事件源跟随容器尺寸，不自己建观察者。
- **主题：** 颜色来自文档根上的 CSS 变量 `--chart-primary`、`--chart-palette`（逗号分隔的颜色）、`--chart-text`、`--chart-muted`、`--chart-background`、`--chart-grid`。改了这些变量后调用 `refreshCharts(host)`，当前所有图表重新读取主题。蓝图里显式写出的颜色优先。
- **状态：** 图表根元素带 `data-chart-status`（`loading`、`ready`、`failed`）。加载中显示一个 `role="status"` 的占位层；库加载失败或绘制抛错时经宿主 `onError` 报告 `CHART_FAILED`（原错误在 `cause`），该节点显示 `role="alert"` 的提示，其他节点不受影响。

## 错误码（source `part.chart`）

`CHART_FAILED`（库加载失败，或创建、更新图表时抛错）、`CHART_DATA_INVALID`（金融图表某个系列的 `time` 不是严格递增；该系列不绘制，其他系列照常）。
