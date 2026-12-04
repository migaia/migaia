/**
 * Shadcn calendar part (`shadcn:calendar`): a month view. Metadata composes previous and next
 * steps, a heading and a `shadcn:calendar-grid` of weekday labels and `shadcn:calendar-day` days,
 * usually from a template over `calendarMonth`. `month` picks the shown month (the month of `value`
 * when unbound) and `value` the selected day; a step reports the new month on `monthChange` and a
 * day reports its date on `change`, both as ISO text that metadata writes back to the bound
 * stores.
 */
import { useMemo, type ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'
import { CalendarScope, steppedMonth, type ICalendarScope } from '../../calendar-scope.ts'

/** Props accepted by `ShadcnCalendar`. */
type IShadcnCalendarProps = {
  readonly value?: string
  readonly month?: string
  readonly minDate?: string
  readonly maxDate?: string
  readonly disabled?: boolean
  readonly testId?: string
  readonly children?: ReactNode
  readonly onChange?: (value: string) => void
  readonly onMonthChange?: (month: string) => void
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnCalendar',
  container: true,
  props: {
    value: 'string',
    month: 'string',
    minDate: 'string',
    maxDate: 'string',
    disabled: 'boolean',
    className: 'string',
    testId: 'string'
  },
  events: ['change', 'monthChange'],
  eventPayloads: { change: { type: 'string' }, monthChange: { type: 'string' } },
  editor: {
    category: 'form',
    title: { zh: '日历', en: 'Calendar' },
    label: 'Calendar',
    description: {
      zh: '按月显示的日期选择，选中日期或翻月时上报',
      en: 'Month view reporting a picked date on change and a new month on monthChange.'
    },
    examples: [
      {
        value: '2026-11-25',
        month: '2026-11',
        minDate: '2026-11-01',
        maxDate: '2026-12-31',
        disabled: false,
        className: 'shadow-sm',
        testId: 'shadcn-calendar'
      }
    ]
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Reports `iso` through `props.onChange` unless it is already the selected day. */
function pickDay(props: IShadcnCalendarProps, iso: string): void {
  if (iso === props.value) return
  props.onChange?.(iso)
}

/** Shown month: the bound `month`, else the month of the selected day, else empty. */
function shownMonth(props: IShadcnCalendarProps): string {
  return props.month ?? props.value?.slice(0, 7) ?? ''
}

/** Month view sharing the selection, month and range with its composed children. */
export function ShadcnCalendar(props: IShadcnCalendarProps) {
  /** Scope for children; rebuilt when the selection, month, range, flag or a listener changes. */
  const scope = useMemo<ICalendarScope>(
    () => ({
      value: props.value ?? '',
      month: shownMonth(props),
      minDate: props.minDate ?? '',
      maxDate: props.maxDate ?? '',
      disabled: props.disabled === true,
      pick: (iso) => pickDay(props, iso),
      step: (delta) => props.onMonthChange?.(steppedMonth(shownMonth(props), delta))
    }),
    [
      props.value,
      props.month,
      props.minDate,
      props.maxDate,
      props.disabled,
      props.onChange,
      props.onMonthChange
    ]
  )
  return (
    <CalendarScope.Provider value={scope}>
      <div
        data-slot="calendar"
        className={`grid w-fit grid-cols-[auto_1fr_auto] items-center gap-2 rounded-lg border bg-card p-3 text-card-foreground ${props.className ?? ''}`}
        style={props.style}
        {...(props.attrs as object)}
        {...testIdAttr(props.testId)}
      >
        {props.children}
      </div>
    </CalendarScope.Provider>
  )
}
