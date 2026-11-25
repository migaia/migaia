/**
 * Browser-safe runtime entry of `@migaia/part-plugin-chart`: chart theme helpers and error identity
 * with zero `@migaia/part-host` or Node-only imports.
 */
export { paletteOf, readChartTheme, refreshCharts, type IChartTheme } from './theme.ts'
export { ERROR_SOURCE, PartChartErrorCode, type IPartChartErrorCode } from './error-code.ts'
