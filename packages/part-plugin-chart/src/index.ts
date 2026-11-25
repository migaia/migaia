/**
 * Public entry of `@migaia/part-plugin-chart`: configurable chart plugins (`chartPlugins`,
 * `echartsPlugin`, `lightweightPlugin`, `vegaPlugin`, `rechartsPlugin`) and theme helpers.
 * Individual chart libraries are imported exclusively through their tree-shaken subpaths
 * (`/echarts`, `/lightweight`, `/vega`, `/recharts`).
 */
export {
  chartCodegenPlugins as chartPlugins,
  chartCodegenPlugins,
  echartsCodegenPlugin as echartsPlugin,
  echartsCodegenPlugin,
  lightweightCodegenPlugin as lightweightPlugin,
  lightweightCodegenPlugin,
  rechartsCodegenPlugin as rechartsPlugin,
  rechartsCodegenPlugin,
  vegaCodegenPlugin as vegaPlugin,
  vegaCodegenPlugin,
  type IChartBundlePluginOptions as IChartPluginsOptions,
  type IChartBundlePluginOptions,
  type IEchartsCodegenPluginOptions as IEchartsPluginOptions,
  type IEchartsCodegenPluginOptions,
  type ILightweightCodegenPluginOptions as ILightweightPluginOptions,
  type ILightweightCodegenPluginOptions,
  type IRechartsCodegenPluginOptions as IRechartsPluginOptions,
  type IRechartsCodegenPluginOptions,
  type IVegaCodegenPluginOptions as IVegaPluginOptions,
  type IVegaCodegenPluginOptions
} from './codegen.ts'
export {
  ERROR_SOURCE,
  paletteOf,
  PartChartErrorCode,
  readChartTheme,
  refreshCharts,
  type IChartTheme,
  type IPartChartErrorCode
} from './runtime-entry.ts'
