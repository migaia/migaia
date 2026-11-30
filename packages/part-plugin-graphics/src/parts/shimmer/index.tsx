/** GPU loading skeleton sheen material replacing CSS shimmer (`graphics:shimmer`). */
import { definePart, type IRootProps } from '@migaia/part-host'
import { MaterialSurface, type IMaterialCommonProps } from '../../material-host.tsx'
import { SHIMMER_SPEC } from '../../materials-extra.ts'

/** Props accepted by `GraphicsShimmer`. */
export type IGraphicsShimmerProps = {
  readonly speed?: number
  readonly intensity?: number
  readonly angle?: number
} & IMaterialCommonProps &
  IRootProps

export default definePart({
  examples: [{ speed: 0.6, intensity: 0.35, angle: 25, width: 320, height: 120, animate: false }],
  library: 'graphics',
  component: 'GraphicsShimmer',
  editor: {
    title: { zh: '微光骨架', en: 'Shimmer' },
    description: {
      zh: '加载占位态使用的流动微光效果',
      en: 'Animated loading shimmer wave overlay'
    },
    category: { zh: '动效', en: 'Motion' }
  },
  props: {
    speed: 'number',
    intensity: 'number',
    angle: 'number',
    width: 'number',
    height: 'number',
    animate: 'boolean',
    testId: 'string'
  }
})

/** Token-bound GPU shimmer overlay for loading skeletons. */
export function GraphicsShimmer(props: IGraphicsShimmerProps) {
  return (
    <MaterialSurface
      spec={SHIMMER_SPEC}
      params={{
        speed: props.speed,
        intensity: props.intensity,
        angle: props.angle,
        width: props.width,
        height: props.height,
        animate: props.animate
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
