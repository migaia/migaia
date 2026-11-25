/**
 * Chart plugin root metadata barrel; import concrete adapters via subpath exports (`./echarts`,
 * `./lightweight`, `./recharts`, `./vega`).
 */
export const CHART_ADAPTERS = ['echarts', 'lightweight', 'recharts', 'vega'] as const
