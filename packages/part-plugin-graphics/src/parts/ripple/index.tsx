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
  examples: [{ testId: 'ripple-example' }],
  library: 'graphics',
  component: 'GraphicsRipple',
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
