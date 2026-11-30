/** Hover/focus light sweep sheen material (`graphics:sheen`). */
import { definePart, type IRootProps } from '@migaia/part-host'
import { MaterialSurface, type IMaterialCommonProps } from '../../material-host.tsx'
import { SHEEN_SPEC } from '../../materials.ts'

/** Props accepted by `GraphicsSheen`. */
export type IGraphicsSheenProps = {
  readonly active?: boolean
  readonly intensity?: number
  readonly angle?: number
} & IMaterialCommonProps &
  IRootProps

export default definePart({
  examples: [{ active: true, intensity: 0.4, angle: 35, width: 320, height: 120, animate: false }],
  library: 'graphics',
  component: 'GraphicsSheen',
  props: {
    active: 'boolean',
    intensity: 'number',
    angle: 'number',
    width: 'number',
    height: 'number',
    animate: 'boolean',
    testId: 'string'
  }
})

/** Purposeful token-tinted light sweep for hovered or focused cards and buttons. */
export function GraphicsSheen(props: IGraphicsSheenProps) {
  return (
    <MaterialSurface
      spec={SHEEN_SPEC}
      params={{
        active: props.active,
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
