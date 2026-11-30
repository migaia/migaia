/** Editor canvas dot-grid material matching `snapStep` (`graphics:dot-grid`). */
import { definePart, type IRootProps } from '@migaia/part-host'
import { MaterialSurface, type IMaterialCommonProps } from '../../material-host.tsx'
import { DOT_GRID_SPEC } from '../../materials.ts'

/** Props accepted by `GraphicsDotGrid`. */
export type IGraphicsDotGridProps = {
  readonly snapStep?: number
  readonly dotRadius?: number
} & IMaterialCommonProps &
  IRootProps

export default definePart({
  examples: [{ snapStep: 16, dotRadius: 1.2, width: 320, height: 180 }],
  library: 'graphics',
  component: 'GraphicsDotGrid',
  props: {
    snapStep: 'number',
    dotRadius: 'number',
    width: 'number',
    height: 'number',
    testId: 'string'
  }
})

/** Token-bound dot grid background aligned to the editor canvas `snapStep`. */
export function GraphicsDotGrid(props: IGraphicsDotGridProps) {
  return (
    <MaterialSurface
      spec={DOT_GRID_SPEC}
      params={{
        snapStep: props.snapStep,
        dotRadius: props.dotRadius,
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
