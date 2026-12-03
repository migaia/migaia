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
  escape: {
    reason: 'draws a token-bound shader material on a WebGL or 2D canvas',
    kind: 'native-render'
  },
  examples: [
    {
      testId: 'graphics-shimmer',
      speed: 0.65,
      intensity: 0.68,
      angle: 0.3,
      width: 320,
      height: 140,
      animate: true
    }
  ],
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
