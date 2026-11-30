/** Concentric radial-map shader material (`graphics:radial-map`). */
import { definePart, type IRootProps } from '@migaia/part-host'
import { MaterialSurface, type IMaterialCommonProps } from '../../material-host.tsx'
import { RADIAL_MAP_SPEC } from '../../materials.ts'

/** Props accepted by `GraphicsRadialMap`. */
export type IGraphicsRadialMapProps = {
  readonly nodes?: number
  readonly edges?: number
  readonly rings?: number
  readonly dimmed?: boolean
} & IMaterialCommonProps &
  IRootProps

export default definePart({
  examples: [
    {
      nodes: [{ id: 'root', label: 'Orders' }],
      edges: [],
      rings: 3,
      width: 320,
      height: 200,
      animate: false
    }
  ],
  library: 'graphics',
  component: 'GraphicsRadialMap',
  props: {
    nodes: 'number',
    edges: 'number',
    rings: 'number',
    dimmed: 'boolean',
    width: 'number',
    height: 'number',
    animate: 'boolean',
    testId: 'string'
  }
})

/** Token-bound concentric rings around a focal pivot for sign-in and empty-state art. */
export function GraphicsRadialMap(props: IGraphicsRadialMapProps) {
  return (
    <MaterialSurface
      spec={RADIAL_MAP_SPEC}
      params={{
        nodes: props.nodes,
        edges: props.edges,
        rings: props.rings,
        dimmed: props.dimmed,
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
