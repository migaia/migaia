/**
 * Shadcn calendar heading part (`shadcn:calendar-heading`): shows the month the enclosing
 * `shadcn:calendar` displays, as `YYYY-MM`.
 */
import { useContext } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'
import { CalendarScope } from '../../calendar-scope.ts'

/** Props accepted by `ShadcnCalendarHeading`. */
type IShadcnCalendarHeadingProps = { readonly testId?: string } & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnCalendarHeading',
  props: { className: 'string', testId: 'string' },
  events: [],
  editor: {
    preview: { parents: [{ part: 'shadcn:calendar' }] },
    category: 'form',
    title: { zh: '月份标题', en: 'Month heading' },
    label: 'Month heading',
    description: { zh: '显示日历当前月份', en: 'Shows the month the calendar displays.' },
    examples: [{ className: 'text-sm', testId: 'shadcn-calendar-heading' }],
    dropConstraints: { maxChildren: 0 }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Centered month label announced when it changes. */
export function ShadcnCalendarHeading(props: IShadcnCalendarHeadingProps) {
  /** Enclosing calendar. */
  const scope = useContext(CalendarScope)
  return (
    <span
      data-slot="calendar-heading"
      aria-live="polite"
      className={`text-center text-xs font-medium tabular-nums ${props.className ?? ''}`}
      style={props.style}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
    >
      {scope.month}
    </span>
  )
}
