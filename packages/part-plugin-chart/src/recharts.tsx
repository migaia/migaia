/**
 * `@migaia/part-plugin-chart/recharts`: Tree-shaken Recharts React components
 * (`RechartsContainerPart`, `RcLinePart`, `RcBarPart`, `RcAreaPart`, `RcXAxisPart`, `RcYAxisPart`,
 * `RcTooltipPart`, `RcLegendPart`, `RcGridPart`) and configurable `rechartsPlugin(options?)`.
 */
export {
  rechartsCodegenPlugin as rechartsPlugin,
  rechartsCodegenPlugin,
  type IRechartsCodegenPluginOptions as IRechartsPluginOptions,
  type IRechartsCodegenPluginOptions
} from './codegen.ts'
export {
  RcAreaPart,
  RcBarPart,
  RcGridPart,
  RcLegendPart,
  RcLinePart,
  RcTooltipPart,
  RcXAxisPart,
  RcYAxisPart,
  RechartsContainerPart,
  type IRechartsContainerProps
} from './recharts-runtime.tsx'
