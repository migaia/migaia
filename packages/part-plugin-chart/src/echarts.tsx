/**
 * `@migaia/part-plugin-chart/echarts`: Tree-shaken ECharts React component (`EChartsPart`) and
 * configurable `echartsPlugin(options?)`.
 */
export {
  echartsCodegenPlugin as echartsPlugin,
  echartsCodegenPlugin,
  type IEchartsCodegenPluginOptions as IEchartsPluginOptions,
  type IEchartsCodegenPluginOptions
} from './codegen.ts'
export { EChartsPart, type IEChartsPartProps } from './echarts-runtime.tsx'
