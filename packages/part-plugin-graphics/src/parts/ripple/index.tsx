/** Subtle one-shot primary-action press ripple in token accent colour (`graphics:ripple`). */
import { definePart, type IRootProps } from '@migaia/part-host'
import { MaterialSurface, type IMaterialCommonProps } from '../../material-host.tsx'
import { RIPPLE_SPEC } from '../../materials-extra.ts'

/** Props accepted by `GraphicsRipple`. */
export type IGraphicsRippleProps = {
  readonly trigger?: string | number
  readonly x?: number
  readonly y?: number
  readonly durationMs?: number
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
      testId: 'graphics-ripple',
      trigger: 1,
      x: 0.5,
      y: 0.5,
      durationMs: 480,
      intensity: 0.5,
      width: 320,
      height: 180,
      animate: false
    }
  ],
  library: 'graphics',
  component: 'GraphicsRipple',
  editor: {
    title: { zh: '涟漪动效', en: 'Ripple' },
    description: { zh: '主操作按压触发的扩散水波涟漪', en: 'Expanding press ripple wave effect' },
    category: { zh: '动效', en: 'Motion' }
  },
  props: {
    trigger: 'string',
    x: 'number',
    y: 'number',
    durationMs: 'number',
    intensity: 'number',
    width: 'number',
    height: 'number',
    animate: 'boolean',
    testId: 'string'
  }
})

/** One-shot subtle accent press ripple for primary actions. */
export function GraphicsRipple(props: IGraphicsRippleProps) {
  return (
    <MaterialSurface
      spec={RIPPLE_SPEC}
      params={{
        trigger: props.trigger,
        x: props.x,
        y: props.y,
        durationMs: props.durationMs,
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
