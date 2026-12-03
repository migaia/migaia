/** Soft radial focal ambient glow material (`graphics:pivot-glow`). */
import { definePart, type IRootProps } from '@migaia/part-host'
import { MaterialSurface, type IMaterialCommonProps } from '../../material-host.tsx'
import { PIVOT_GLOW_SPEC } from '../../materials.ts'

/** Props accepted by `GraphicsPivotGlow`. */
export type IGraphicsPivotGlowProps = {
  readonly x?: number
  readonly y?: number
  readonly radius?: number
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
      testId: 'graphics-pivot-glow',
      x: 0.5,
      y: 0.5,
      radius: 0.48,
      intensity: 0.78,
      width: 320,
      height: 180
    }
  ],
  library: 'graphics',
  component: 'GraphicsPivotGlow',
  editor: {
    title: { zh: '焦点光晕', en: 'Pivot Glow' },
    description: {
      zh: '跟随锚点的径向焦点辉光背景',
      en: 'Radial focus glow anchored to a focal point'
    },
    category: { zh: '图形与特效', en: 'Graphics & Effects' }
  },
  props: {
    x: 'number',
    y: 'number',
    radius: 'number',
    intensity: 'number',
    width: 'number',
    height: 'number',
    testId: 'string'
  }
})

/** Soft token-accent radial light placed behind a focal pivot or hero surface. */
export function GraphicsPivotGlow(props: IGraphicsPivotGlowProps) {
  return (
    <MaterialSurface
      spec={PIVOT_GLOW_SPEC}
      params={{
        x: props.x,
        y: props.y,
        radius: props.radius,
        intensity: props.intensity,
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
