/**
 * `@migaia/part-plugin-chart/vega`: Tree-shaken Vega-Lite React component (`VegaPart`) and
 * configurable `vegaPlugin(options?)`.
 */
export {
  vegaCodegenPlugin as vegaPlugin,
  vegaCodegenPlugin,
  type IVegaCodegenPluginOptions as IVegaPluginOptions,
  type IVegaCodegenPluginOptions
} from './codegen.ts'
export { VegaPart, type IVegaPartProps } from './vega-runtime.tsx'
