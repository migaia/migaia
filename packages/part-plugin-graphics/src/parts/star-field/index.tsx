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
  examples: [{ testId: 'star-field-example' }],
  library: 'graphics',
  component: 'GraphicsStarField',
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
