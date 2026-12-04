/**
 * Shadcn calendar weekday part (`shadcn:calendar-weekday`): one weekday label at the top of a
 * `shadcn:calendar-grid` column.
 */
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnCalendarWeekday`. */
type IShadcnCalendarWeekdayProps = {
  readonly text?: string
  readonly testId?: string
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnCalendarWeekday',
  props: { text: 'string', className: 'string', testId: 'string' },
  events: [],
  editor: {
    preview: { parents: [{ part: 'shadcn:calendar-grid' }] },
    category: 'form',
    title: { zh: '星期标签', en: 'Weekday' },
    label: 'Weekday',
    description: { zh: '日期网格一列顶部的星期名', en: 'Weekday name above a grid column.' },
    examples: [
      { text: { zh: '一', en: 'M' }, className: 'font-semibold', testId: 'shadcn-calendar-weekday' }
    ],
    dropConstraints: { maxChildren: 0 }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Muted weekday label. */
export function ShadcnCalendarWeekday(props: IShadcnCalendarWeekdayProps) {
  return (
    <div
      data-slot="calendar-weekday"
      className={`size-7 font-medium leading-7 text-muted-foreground ${props.className ?? ''}`}
      style={props.style}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
    >
      {props.text}
    </div>
  )
}
