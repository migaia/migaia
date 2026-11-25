import { describe, expect, it } from 'vitest'
import { CHART_ADAPTERS } from '../src/index.ts'
import { EChartsErrorCode, echartsPartConfig } from '../src/echarts/index.ts'
import { LightweightErrorCode, lightweightChartPartConfig } from '../src/lightweight/index.ts'
import { rechartsPartConfig } from '../src/recharts/index.ts'
import { VegaErrorCode, vegaChartPartConfig } from '../src/vega/index.ts'

describe('@migaia/part-plugin-chart', () => {
  it('exposes all four isolated chart adapter subpaths and coded error tables', () => {
    expect(CHART_ADAPTERS).toEqual(['echarts', 'lightweight', 'recharts', 'vega'])
    expect(echartsPartConfig.kind).toBe('part')
    expect(lightweightChartPartConfig.kind).toBe('part')
    expect(rechartsPartConfig.kind).toBe('part')
    expect(vegaChartPartConfig.kind).toBe('part')
    expect(EChartsErrorCode.CHART_FAILED).toBe('CHART_FAILED')
    expect(LightweightErrorCode.CHART_DATA_INVALID).toBe('CHART_DATA_INVALID')
    expect(VegaErrorCode.CHART_FAILED).toBe('CHART_FAILED')
  })
})
