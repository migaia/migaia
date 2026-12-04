/**
 * Shadcn calendar day part (`shadcn:calendar-day`): one day of the enclosing `shadcn:calendar`. It
 * is pressed while selected, dimmed when it belongs to a neighbouring month, disabled outside the
 * allowed range, and reports its date when picked.
 */
import { useContext } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'
import { CalendarScope, isCalendarDayOpen } from '../../calendar-scope.ts'

/** Props accepted by `ShadcnCalendarDay`. */
type IShadcnCalendarDayProps = {
  readonly iso?: string
  readonly day?: number
  readonly inMonth?: boolean
  readonly testId?: string
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnCalendarDay',
  props: {
    iso: 'string',
    day: 'number',
    inMonth: 'boolean',
    className: 'string',
    testId: 'string'
  },
  events: [],
  editor: {
    preview: { parents: [{ part: 'shadcn:calendar' }] },
    category: 'form',
    title: { zh: '日期', en: 'Day' },
    label: 'Day',
    description: {
      zh: '日历中的一天，选中时高亮，超出范围时禁用',
      en: 'One day; highlighted while selected, disabled outside the allowed range.'
    },
    examples: [
      {
        iso: '2026-11-25',
        day: 25,
        inMonth: true,
        className: 'font-medium',
        testId: 'shadcn-calendar-day'
      }
    ],
    dropConstraints: { maxChildren: 0 }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Day button showing `day`. */
export function ShadcnCalendarDay(props: IShadcnCalendarDayProps) {
  /** Enclosing calendar. */
  const scope = useContext(CalendarScope)
  /** Date this day reports. */
  const iso = props.iso ?? ''
  return (
    <button
      type="button"
      data-slot="calendar-day"
      data-outside={props.inMonth !== true}
      aria-pressed={scope.value === iso}
      disabled={!isCalendarDayOpen(scope, iso)}
      className={`size-7 rounded-md text-xs tabular-nums text-foreground transition-colors hover:bg-accent disabled:pointer-events-none disabled:opacity-40 data-[outside=true]:text-muted-foreground/50 aria-pressed:bg-primary aria-pressed:text-primary-foreground ${props.className ?? ''}`}
      style={props.style}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
      onClick={() => scope.pick(iso)}
    >
      {props.day}
    </button>
  )
}
