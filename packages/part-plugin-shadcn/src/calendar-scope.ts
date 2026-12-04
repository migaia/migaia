/**
 * Month grid and shared scope of a `shadcn:calendar`. A project derive calls `calendarMonth` with
 * the shown month, and metadata composes one `shadcn:calendar-day` per entry of `days` through a
 * template. The calendar root shares the selected day, the shown month and the allowed range with
 * its composed children.
 */
import { createContext } from 'react'
import { buildMonthGrid, formatIsoDate, parseYearMonth, stepMonth } from './calendar-date-grid.ts'

/** One day of the month grid; `inMonth` is false for the days of neighbouring months. */
export type ICalendarDay = {
  readonly key: string
  readonly iso: string
  readonly day: number
  readonly inMonth: boolean
}

/** Input of `calendarMonth`: the shown month as `YYYY-MM` (a full date also works). */
export type ICalendarMonthInput = { readonly month?: string }

/** Six-week grid of the shown month plus the months before and after it, as `YYYY-MM`. */
export type ICalendarMonth = {
  readonly month: string
  readonly days: readonly ICalendarDay[]
  readonly previous: string
  readonly next: string
}

/** `YYYY-MM` of a year and 0-based month. */
function yearMonthText(year: number, month: number): string {
  return formatIsoDate(year, month, 1).slice(0, 7)
}

/** Computes the six-week grid of `input.month`, falling back to the current month. */
export function calendarMonth(input: ICalendarMonthInput): ICalendarMonth {
  /** Shown month. */
  const cursor = parseYearMonth(input.month)
  /** Month before the shown one. */
  const before = stepMonth(cursor, -1)
  /** Month after the shown one. */
  const after = stepMonth(cursor, 1)
  return {
    month: yearMonthText(cursor.year, cursor.month),
    days: buildMonthGrid(cursor.year, cursor.month).map((cell) => ({ key: cell.iso, ...cell })),
    previous: yearMonthText(before.year, before.month),
    next: yearMonthText(after.year, after.month)
  }
}

/** Selected day, shown month, allowed range and reporters of the enclosing calendar. */
export type ICalendarScope = {
  readonly value: string
  readonly month: string
  readonly minDate: string
  readonly maxDate: string
  readonly disabled: boolean
  readonly pick: (iso: string) => void
  readonly step: (delta: -1 | 1) => void
}

/** Scope outside any calendar: nothing selected, no range, picks and steps dropped. */
export const CalendarScope = createContext<ICalendarScope>({
  value: '',
  month: '',
  minDate: '',
  maxDate: '',
  disabled: false,
  pick: () => undefined,
  step: () => undefined
})

/** True when `iso` may be picked: the calendar is enabled and `iso` lies in the allowed range. */
export function isCalendarDayOpen(scope: ICalendarScope, iso: string): boolean {
  if (scope.disabled) return false
  if (scope.minDate !== '' && iso < scope.minDate) return false
  return scope.maxDate === '' || iso <= scope.maxDate
}

/** `YYYY-MM` one month before or after `month`. */
export function steppedMonth(month: string, delta: -1 | 1): string {
  /** Shown month. */
  const target = stepMonth(parseYearMonth(month), delta)
  return yearMonthText(target.year, target.month)
}
