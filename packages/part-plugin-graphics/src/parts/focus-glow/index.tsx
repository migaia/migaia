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
  escape: {
    reason: 'draws a token-bound shader material on a WebGL or 2D canvas',
    kind: 'native-render'
  },
  examples: [
    {
      testId: 'graphics-focus-glow',
      active: true,
      intensity: 0.85,
      spread: 0.14,
      width: 320,
      height: 140
    }
  ],
  library: 'graphics',
  component: 'GraphicsFocusGlow',
  editor: {
    title: { zh: '聚焦光晕', en: 'Focus Glow' },
    description: { zh: '激活表面周围的柔和聚焦辉光', en: 'Soft focus glow around active surfaces' },
    category: { zh: '图形与特效', en: 'Graphics & Effects' }
  },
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
