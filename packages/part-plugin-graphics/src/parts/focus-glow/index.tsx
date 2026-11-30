/**
 * GPU `--accent-glow` focus halo for large surfaces such as maps and canvases
 * (`graphics:focus-glow`).
 */
import { definePart, type IRootProps } from '@migaia/part-host'
import { MaterialSurface, type IMaterialCommonProps } from '../../material-host.tsx'
import { FOCUS_GLOW_SPEC } from '../../materials-extra.ts'

/** Props accepted by `GraphicsFocusGlow`. */
export type IGraphicsFocusGlowProps = {
  readonly active?: boolean
  readonly intensity?: number
  readonly spread?: number
} & IMaterialCommonProps &
  IRootProps

export default definePart({
  examples: [{ active: true, intensity: 0.6, spread: 24, width: 320, height: 80 }],
  library: 'graphics',
  component: 'GraphicsFocusGlow',
  props: {
    active: 'boolean',
    intensity: 'number',
    spread: 'number',
    width: 'number',
    height: 'number',
    testId: 'string'
  }
})

/** Token-accent GPU perimeter focus glow for large interactive surfaces. */
export function GraphicsFocusGlow(props: IGraphicsFocusGlowProps) {
  return (
    <MaterialSurface
      spec={FOCUS_GLOW_SPEC}
      params={{
        active: props.active,
        intensity: props.intensity,
        spread: props.spread,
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
