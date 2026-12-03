/** Sparse twinkling star-field shader material (`graphics:star-field`). */
import { definePart, type IRootProps } from '@migaia/part-host'
import { MaterialSurface, type IMaterialCommonProps } from '../../material-host.tsx'
import { STAR_FIELD_SPEC } from '../../materials.ts'

/** Props accepted by `GraphicsStarField`. */
export type IGraphicsStarFieldProps = {
  readonly density?: number
  readonly depth?: number
  readonly twinkle?: number
} & IMaterialCommonProps &
  IRootProps

export default definePart({
  escape: {
    reason: 'draws a token-bound shader material on a WebGL or 2D canvas',
    kind: 'native-render'
  },
  examples: [
    {
      testId: 'graphics-star-field',
      density: 60,
      depth: 0.8,
      twinkle: 0.3,
      width: 320,
      height: 180,
      animate: false
    }
  ],
  library: 'graphics',
  component: 'GraphicsStarField',
  editor: {
    title: { zh: '星空背景', en: 'Star Field' },
    description: {
      zh: '多层视差与柔和闪烁的星空点阵背景',
      en: 'Layered twinkling starfield backdrop'
    },
    category: { zh: '图形与特效', en: 'Graphics & Effects' }
  },
  props: {
    density: 'number',
    depth: 'number',
    twinkle: 'number',
    width: 'number',
    height: 'number',
    animate: 'boolean',
    testId: 'string'
  }
})

/** Sparse token-coloured star/point field with configurable density, depth, and twinkle. */
export function GraphicsStarField(props: IGraphicsStarFieldProps) {
  return (
    <MaterialSurface
      spec={STAR_FIELD_SPEC}
      params={{
        density: props.density,
        depth: props.depth,
        twinkle: props.twinkle,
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
