/** Slow token-coloured ambient gradient mesh material (`graphics:gradient-field`). */
import { definePart, type IRootProps } from '@migaia/part-host'
import { MaterialSurface, type IMaterialCommonProps } from '../../material-host.tsx'
import { GRADIENT_FIELD_SPEC } from '../../materials.ts'

/** Props accepted by `GraphicsGradientField`. */
export type IGraphicsGradientFieldProps = {
  readonly speed?: number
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
      testId: 'graphics-gradient-field',
      speed: 0.2,
      intensity: 0.5,
      width: 320,
      height: 180,
      animate: false
    }
  ],
  library: 'graphics',
  component: 'GraphicsGradientField',
  editor: {
    title: { zh: '渐变背景', en: 'Gradient Field' },
    description: {
      zh: '绑定主题色的缓慢流动渐变背景',
      en: 'Slow theme-bound gradient background field'
    },
    category: { zh: '图形与特效', en: 'Graphics & Effects' }
  },
  props: {
    speed: 'number',
    intensity: 'number',
    width: 'number',
    height: 'number',
    animate: 'boolean',
    testId: 'string'
  }
})

/** Slow token-coloured gradient mesh for large ambient backgrounds. */
export function GraphicsGradientField(props: IGraphicsGradientFieldProps) {
  return (
    <MaterialSurface
      spec={GRADIENT_FIELD_SPEC}
      params={{
        speed: props.speed,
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
