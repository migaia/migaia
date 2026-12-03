/** Subtle film-grain noise overlay material (`graphics:grain`). */
import { definePart, type IRootProps } from '@migaia/part-host'
import { MaterialSurface, type IMaterialCommonProps } from '../../material-host.tsx'
import { GRAIN_SPEC } from '../../materials.ts'

/** Props accepted by `GraphicsGrain`. */
export type IGraphicsGrainProps = {
  readonly opacity?: number
  readonly scale?: number
} & IMaterialCommonProps &
  IRootProps

export default definePart({
  escape: {
    reason: 'draws a token-bound shader material on a WebGL or 2D canvas',
    kind: 'native-render'
  },
  examples: [{ testId: 'graphics-grain', opacity: 0.08, scale: 1.2, width: 320, height: 180 }],
  library: 'graphics',
  component: 'GraphicsGrain',
  editor: {
    title: { zh: '颗粒质感', en: 'Film Grain' },
    description: {
      zh: '为大背景面叠加细腻胶片颗粒纹理',
      en: 'Subtle film-grain surface texture overlay'
    },
    category: { zh: '图形与特效', en: 'Graphics & Effects' }
  },
  props: {
    opacity: 'number',
    scale: 'number',
    width: 'number',
    height: 'number',
    testId: 'string'
  }
})

/** Subtle token-tinted surface grain texture. */
export function GraphicsGrain(props: IGraphicsGrainProps) {
  return (
    <MaterialSurface
      spec={GRAIN_SPEC}
      params={{
        opacity: props.opacity,
        scale: props.scale,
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
