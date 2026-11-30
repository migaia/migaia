/** Lit trajectory trail shader material with moving Agent and Human heads (`graphics:trail`). */
import { definePart, type IRootProps } from '@migaia/part-host'
import { MaterialSurface, type IMaterialCommonProps } from '../../material-host.tsx'
import { TRAIL_SPEC } from '../../materials.ts'

/** Props accepted by `GraphicsTrail`. */
export type IGraphicsTrailProps = {
  readonly speed?: number
  readonly showHuman?: boolean
} & IMaterialCommonProps &
  IRootProps

export default definePart({
  examples: [{ speed: 0.4, showHuman: true, width: 320, height: 180, animate: false }],
  library: 'graphics',
  component: 'GraphicsTrail',
  props: {
    speed: 'number',
    showHuman: 'boolean',
    width: 'number',
    height: 'number',
    animate: 'boolean',
    testId: 'string'
  }
})

/** Lit token-coloured path with moving Agent and Human markers. */
export function GraphicsTrail(props: IGraphicsTrailProps) {
  return (
    <MaterialSurface
      spec={TRAIL_SPEC}
      params={{
        speed: props.speed,
        showHuman: props.showHuman,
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
