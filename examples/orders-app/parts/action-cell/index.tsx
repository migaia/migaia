import { Button } from '@migaia/part-plugin-shadcn/ui/button'
import { definePart, type ICellRenderProps } from '@migaia/part-host'

/** DataTable cell with the row action button of its column; disabled once the order shipped. */
export default definePart({
  component: 'ActionCell',
  role: 'cell',
  escape: {
    reason: 'fires the row action of its column with the row id from inside a DataTable cell',
    kind: 'primitive'
  },
  editor: {
    title: { zh: '行操作单元格', en: 'Row Action Cell' },
    description: {
      zh: '触发所在列行操作的按钮单元格',
      en: 'Cell button that fires the row action of its column'
    },
    category: { zh: '表格单元格', en: 'Table Cells' },
    examples: [{ value: 'paid' }]
  },
  props: {},
  events: ['action'],
  eventPayloads: { action: { type: 'shape', fields: { action: 'string', id: 'string' } } }
})

/** Outline button labelled by its column; a press fires the column action with the row id. */
export function ActionCell(props: ICellRenderProps) {
  return (
    <Button
      size="xs"
      variant="outline"
      disabled={props.row.status === 'shipped'}
      onClick={() =>
        props.onAction?.({ action: props.column.action ?? props.column.field, id: props.row.id })
      }
    >
      {props.column.label ?? props.column.header}
    </Button>
  )
}
