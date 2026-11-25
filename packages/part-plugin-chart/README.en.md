# @migaia/part-plugin-chart

[中文](./README.md) · [Guide](./USEGUIDE.en.md)

Chart parts for part hosts. Each chart library is a separate plugin, imported from its own subpath. The main entry contains no chart library: it holds the helper code those plugins share, and a project uses the same helpers to write its own part for another chart library.

| Subpath | Plugin (config key) | Parts | Library to install |
|---|---|---|---|
| `@migaia/part-plugin-chart/echarts` | `echartsPlugin` (`chart-echarts`) | `echarts@1` | `echarts` |
| `@migaia/part-plugin-chart/vega` | `vegaPlugin` (`chart-vega`) | `vega-lite@1` | `vega`, `vega-lite`, `vega-embed` |
| `@migaia/part-plugin-chart/lightweight` | `financialChartPlugin` (`chart-financial`) | `financial-chart@1` | `lightweight-charts` |
| `@migaia/part-plugin-chart/recharts` | `rechartsPlugin` (`chart-recharts`) | `rc-chart@1` and 8 child parts | `recharts` |
| `@migaia/part-plugin-chart` | none | none | none (helpers: `useChart`, `readChartTheme`, `refreshCharts`, …) |

Every chart library is an optional peer dependency: install only the ones you use. When a library's plugin is not in the project, its parts are not in the catalog, so a blueprint using them fails `catalog.id-exists` in doctor and at host load, instead of failing at runtime.

## Start here

Chart plugins contribute parts to the catalog, so they go into the project. `load` is called only when the first chart mounts, so the library stays out of the initial bundle and the CLI never loads it when it reads the project:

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

The entry does not change:

```ts
const host = await createPartHost({
  plugins: [domPlugin(), reactPlugin(), project.plugin(), remotePlugin(remoteOptions)]
})
await host.ready()
host.mount(document.getElementById('app'), 'dashboard')
```

Blueprints write chart nodes directly; data is a literal or a state binding:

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

## Shared behaviour

- **Size:** charts follow their container through the dom plugin's `resize` event source; they create no observer of their own.
- **Theme:** colours come from CSS variables on the document root: `--chart-primary`, `--chart-palette` (comma-separated colours), `--chart-text`, `--chart-muted`, `--chart-background`, `--chart-grid`. After changing them, call `refreshCharts(host)` and every current chart reads the theme again. Colours written explicitly in the blueprint win.
- **Status:** the chart root carries `data-chart-status` (`loading`, `ready`, `failed`). While loading it shows a `role="status"` placeholder. When the library fails to load or drawing throws, the host's `onError` receives `CHART_FAILED` (original error on `cause`) and that node shows a `role="alert"` message; other nodes are unaffected.

## Error codes (source `part.chart`)

`CHART_FAILED` (the library failed to load, or creating or updating a chart threw), `CHART_DATA_INVALID` (a financial chart series has `time` values that are not strictly increasing; that series is not drawn, the others are).
