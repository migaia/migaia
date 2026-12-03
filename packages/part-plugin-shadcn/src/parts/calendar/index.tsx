/** Shared shadcn Calendar part (`shadcn:calendar`) providing an accessible month grid date picker. */
import { useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { DEFAULT_UI_LOCALE, definePart, type IRootProps } from '@migaia/part-host'
import { readDelegatedAttr, testIdAttr, type IShadcnPartInput } from '../../helpers.ts'
import { buildMonthGrid, parseYearMonth, stepMonth } from './date-grid.ts'

/** Computes localized narrow weekday headings starting Sunday via `Intl.DateTimeFormat`. */
function resolveWeekdayHeadings(): readonly string[] {
  /** Active document locale defaulting to `DEFAULT_UI_LOCALE` during SSR. */
  const locale =
    typeof document !== 'undefined' && document.documentElement.lang
      ? document.documentElement.lang
      : DEFAULT_UI_LOCALE
  /** Formatter producing narrow weekday labels for the active locale. */
  const fmt = new Intl.DateTimeFormat(locale, { weekday: 'narrow', timeZone: 'UTC' })
  /** Seven weekday labels starting from Sunday (compile-time fixed bound: 7 days). */
  const out: string[] = []
  for (let i = 0; i < 7; i += 1) {
    out.push(fmt.format(new Date(Date.UTC(2024, 0, 7 + i))))
  }
  return out
}

/** Props accepted by `ShadcnCalendar`. */
type IShadcnCalendarProps = {
  readonly value?: string
  readonly month?: string
  readonly minDate?: string
  readonly maxDate?: string
  readonly disabled?: boolean
  readonly testId?: string
  readonly onChange?: (value: string) => void
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnCalendar',
  props: {
    value: 'string',
    month: 'string',
    minDate: 'string',
    maxDate: 'string',
    disabled: 'boolean',
    testId: 'string'
  },
  events: ['change'],
  eventPayloads: { change: { type: 'string' } },
  editor: {
    category: 'form',
    title: { zh: '日历', en: 'Calendar' },
    label: 'Calendar',
    description: {
      zh: '支持单选或区间选择的日期日历',
      en: 'Interactive monthly date picker emitting YYYY-MM-DD strings on change.'
    },
    examples: [
      { value: '2026-11-25' },
      {
        month: 'month',
        minDate: 'minDate',
        maxDate: 'maxDate',
        disabled: true,
        testId: 'shadcn-calendar'
      }
    ],
    dropConstraints: { maxChildren: 0 }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Shared shadcn monthly calendar grid emitting ISO `YYYY-MM-DD` values on `change`. */
export function ShadcnCalendar(props: IShadcnCalendarProps) {
  /** Active displayed `{ year, month }` controlled locally with month navigation. */
  const [cursor, setCursor] = useState(() => parseYearMonth(props.month ?? props.value))
  /** 42-day grid cells for the active month. */
  const cells = buildMonthGrid(cursor.year, cursor.month)
  /** Readable month-year header label. */
  const heading = `${cursor.year}-${String(cursor.month + 1).padStart(2, '0')}`
  /** Localized weekday headings for the 7-column calendar header. */
  const weekdays = resolveWeekdayHeadings()
  /** Optional explicit `data-testid` attribute. */
  const testAttr = testIdAttr(props.testId)
  return (
    <div
      data-slot="calendar"
      className={`w-fit rounded-lg border bg-card p-3 text-card-foreground ${props.className ?? ''}`}
      style={props.style}
      {...(props.attrs as object)}
      {...testAttr}
      onClick={(e) => {
        if (props.disabled) return
        const iso = readDelegatedAttr(e.target, 'calendar-iso')
        if (iso === undefined) return
        if ((props.minDate && iso < props.minDate) || (props.maxDate && iso > props.maxDate)) return
        props.onChange?.(iso)
      }}
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <button
          type="button"
          aria-label="Previous month"
          disabled={props.disabled}
          onClick={() => setCursor(stepMonth(cursor, -1))}
          className="inline-flex size-7 items-center justify-center rounded-md border hover:bg-accent disabled:opacity-50"
        >
          <ChevronLeft className="size-4" />
        </button>
        <span className="text-xs font-medium tabular-nums">{heading}</span>
        <button
          type="button"
          aria-label="Next month"
          disabled={props.disabled}
          onClick={() => setCursor(stepMonth(cursor, 1))}
          className="inline-flex size-7 items-center justify-center rounded-md border hover:bg-accent disabled:opacity-50"
        >
          <ChevronRight className="size-4" />
        </button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center text-[11px] text-muted-foreground">
        {weekdays.map((wd, idx) => (
          <div key={idx} className="size-7 leading-7 font-medium">
            {wd}
          </div>
        ))}
        {cells.map((cell) => {
          const selected = props.value === cell.iso
          const blocked = Boolean(
            props.disabled ||
            (props.minDate && cell.iso < props.minDate) ||
            (props.maxDate && cell.iso > props.maxDate)
          )
          return (
            <button
              key={cell.iso}
              type="button"
              data-calendar-iso={cell.iso}
              disabled={blocked}
              aria-pressed={selected}
              className={`size-7 rounded-md text-xs tabular-nums transition-colors ${
                selected
                  ? 'bg-primary text-primary-foreground'
                  : cell.inMonth
                    ? 'hover:bg-accent text-foreground'
                    : 'text-muted-foreground/50 hover:bg-accent/50'
              } disabled:pointer-events-none disabled:opacity-40`}
            >
              {cell.day}
            </button>
          )
        })}
      </div>
    </div>
  )
}
