/**
 * `@migaia/part-plugin-chart/lightweight`: Tree-shaken Lightweight Charts financial candlestick /
 * OHLC / line / volume React component (`FinancialChartPart`) and `lightweightPlugin(options?)`.
 */
export {
  lightweightCodegenPlugin as lightweightPlugin,
  lightweightCodegenPlugin,
  type ILightweightCodegenPluginOptions as ILightweightPluginOptions,
  type ILightweightCodegenPluginOptions
} from './codegen.ts'
export {
  FinancialChartPart,
  type IFinancialChartPartProps,
  type IFinancialSeriesSpec
} from './lightweight-runtime.tsx'
