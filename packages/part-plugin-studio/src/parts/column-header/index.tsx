/** DataTable column toolbar (`studio:column-header`): Infer live columns and Add column buttons. */
import { Button } from '@migaia/part-plugin-shadcn/ui/button'
import { definePart, type IRootProps } from '@migaia/part-host'
import type { INodePatch } from '../../studio-helpers/types.ts'

/** Props accepted by `StudioColumnHeader`. */
type IColumnHeaderProps = {
  readonly onPatch?: (patch: INodePatch) => void
} & IRootProps

export default definePart({
  examples: [{ title: 'column-header' }],
  library: 'studio',
  component: 'StudioColumnHeader',
  props: {},
  events: ['patch'],
  eventPayloads: { patch: 'studio-action' }
})

/** Action row for inferring columns from live preview rows or appending a new column. */
export function StudioColumnHeader(props: IColumnHeaderProps) {
  return (
    <div
      {...(props.attrs as object)}
      style={props.style}
      className="flex items-center justify-end gap-1"
    >
      <Button
        variant="outline"
        size="xs"
        onClick={() => props.onPatch?.({ op: 'infer-columns', immediate: true })}
      >
        Infer
      </Button>
      <Button
        variant="outline"
        size="xs"
        onClick={() => props.onPatch?.({ op: 'column-add', immediate: true })}
      >
        + Column
      </Button>
    </div>
  )
}
