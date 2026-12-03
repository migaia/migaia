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
  escape: {
    reason: 'draws a token-bound shader material on a WebGL or 2D canvas',
    kind: 'native-render'
  },
  examples: [
    { testId: 'graphics-dot-grid', snapStep: 16, dotRadius: 1.2, width: 320, height: 180 }
  ],
  library: 'graphics',
  component: 'GraphicsDotGrid',
  editor: {
    title: { zh: '点阵网格', en: 'Dot Grid' },
    description: {
      zh: '与画布吸附步长对齐的点阵背景',
      en: 'Snap-aligned dot-grid background surface'
    },
    category: { zh: '图形与特效', en: 'Graphics & Effects' }
  },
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
