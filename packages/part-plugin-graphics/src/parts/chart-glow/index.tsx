/** GPU chart series emphasis highlight material (`graphics:chart-glow`). */
import { definePart, type IRootProps } from '@migaia/part-host'
import { MaterialSurface, type IMaterialCommonProps } from '../../material-host.tsx'
import { CHART_GLOW_SPEC } from '../../materials-extra.ts'

/** Props accepted by `GraphicsChartGlow`. */
export type IGraphicsChartGlowProps = {
  readonly activeIndex?: number
  readonly count?: number
  readonly intensity?: number
} & IMaterialCommonProps &
  IRootProps

export default definePart({
  escape: {
    reason: 'draws a token-bound shader material on a WebGL or 2D canvas',
    kind: 'native-render'
  },
  examples: [
    {
      testId: 'graphics-chart-glow',
      activeIndex: 2,
      count: 6,
      intensity: 0.45,
      width: 320,
      height: 160
    }
  ],
  library: 'graphics',
  component: 'GraphicsChartGlow',
  editor: {
    title: { zh: '图表辉光', en: 'Chart Glow' },
    description: {
      zh: '随高亮数据系列联动的柔和光晕',
      en: 'Soft highlight glow aligned to active chart series'
    },
    category: { zh: '图形与特效', en: 'Graphics & Effects' }
  },
  props: {
    activeIndex: 'number',
    count: 'number',
    intensity: 'number',
    width: 'number',
    height: 'number',
    testId: 'string'
  }
})

/** Token-bound series highlight overlay that metadata stacks over a chart part. */
export function GraphicsChartGlow(props: IGraphicsChartGlowProps) {
  return (
    <MaterialSurface
      spec={CHART_GLOW_SPEC}
      params={{
        activeIndex: props.activeIndex,
        count: props.count,
        intensity: props.intensity,
        width: props.width,
        height: props.height
      }}
      width={props.width}
      height={props.height}
      testId={props.testId}
      className={props.className}
      style={props.style}
      attrs={props.attrs as Readonly<Record<string, unknown>> | undefined}
    />
  )
}
