/** Animated low-frequency noise backdrop for large empty areas (`graphics:noise-field`). */
import { definePart, type IRootProps } from '@migaia/part-host'
import { MaterialSurface, type IMaterialCommonProps } from '../../material-host.tsx'
import { NOISE_FIELD_SPEC } from '../../materials-extra.ts'

/** Props accepted by `GraphicsNoiseField`. */
export type IGraphicsNoiseFieldProps = {
  readonly speed?: number
  readonly scale?: number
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
      testId: 'graphics-noise-field',
      speed: 0.25,
      scale: 2,
      intensity: 0.35,
      width: 320,
      height: 180,
      animate: false
    }
  ],
  library: 'graphics',
  component: 'GraphicsNoiseField',
  editor: {
    title: { zh: '噪点纹理', en: 'Noise Field' },
    description: {
      zh: '大面积空域的低频柔和噪声背景',
      en: 'Low-frequency noise field for empty surfaces'
    },
    category: { zh: '图形与特效', en: 'Graphics & Effects' }
  },
  props: {
    speed: 'number',
    scale: 'number',
    intensity: 'number',
    width: 'number',
    height: 'number',
    animate: 'boolean',
    testId: 'string'
  }
})

/** Calm token-coloured low-frequency noise field replacing ad-hoc gradient bands. */
export function GraphicsNoiseField(props: IGraphicsNoiseFieldProps) {
  return (
    <MaterialSurface
      spec={NOISE_FIELD_SPEC}
      params={{
        speed: props.speed,
        scale: props.scale,
        intensity: props.intensity,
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
