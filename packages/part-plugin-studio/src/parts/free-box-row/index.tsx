/**
 * Free-layout placement coordinates editor (`studio:free-box-row`): edits `x`, `y`, `w`, `h` in a
 * compact 4-column grid for children inside a `layout: 'free'` container.
 */
import { definePart, type IRootProps } from '@migaia/part-host'
import { FREE_AXES } from '../../studio-helpers/tree.ts'
import type { IFreeBox, INodePatch } from '../../studio-helpers/types.ts'
import { AxisField } from './axis-field.tsx'

/** Props accepted by `StudioFreeBoxRow`. */
type IFreeBoxRowProps = {
  readonly box?: IFreeBox
  readonly readOnly?: boolean
  readonly onPatch?: (patch: INodePatch) => void
} & IRootProps

export default definePart({
  examples: [{ box: { x: '0', y: '0', w: '320', h: '200' } }],
  library: 'studio',
  component: 'StudioFreeBoxRow',
  props: { box: 'object', readOnly: 'boolean' },
  events: ['patch'],
  eventPayloads: { patch: 'studio-action' }
})

/** 4-column numeric placement row for free-layout node geometry. */
export function StudioFreeBoxRow(props: IFreeBoxRowProps) {
  const box = props.box ?? { x: '', y: '', w: '', h: '' }
  return (
    <div {...(props.attrs as object)} style={props.style} className="grid grid-cols-4 gap-1">
      {FREE_AXES.map((axis) => (
        <AxisField
          key={axis}
          axis={axis}
          value={box[axis]}
          readOnly={Boolean(props.readOnly)}
          onPatch={props.onPatch}
        />
      ))}
    </div>
  )
}
