/** Pure date grid helpers behind `calendarMonth` (O(1) fixed 42-day grid). */

/** One cell rendered inside the 42-day calendar month grid. */
export type ICalendarCell = {
  readonly iso: string
  readonly day: number
  readonly inMonth: boolean
}

/** Displayed `{ year, month }` cursor (0-based month). */
export type IYearMonth = {
  readonly year: number
  readonly month: number
}

/** Parses `YYYY-MM` or `YYYY-MM-DD` into `{ year, month }` (0-based month). */
export function parseYearMonth(input: string | undefined): IYearMonth {
  if (input && /^\d{4}-\d{2}/.test(input)) {
    const year = Number(input.slice(0, 4))
    const month = Number(input.slice(5, 7)) - 1
    if (Number.isFinite(year) && month >= 0 && month <= 11) return { year, month }
  }
  /** Fallback current date when no valid ISO month is provided. */
  const now = new Date()
  return { year: now.getFullYear(), month: now.getMonth() }
}

/** Formats year, 0-based month, and day into an ISO `YYYY-MM-DD` string. */
export function formatIsoDate(year: number, month: number, day: number): string {
  /** Normalized calendar date handling month overflow/underflow. */
  const d = new Date(year, month, day)
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${mm}-${dd}`
}

/** Builds a fixed 42-cell calendar grid for `{ year, month }` in O(1). */
export function buildMonthGrid(year: number, month: number): readonly ICalendarCell[] {
  /** Weekday offset (0-6) of the first day of the month. */
  const firstDow = new Date(year, month, 1).getDay()
  /** Total days in the target month. */
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  /** Fixed 42-cell grid entries. */
  const cells: ICalendarCell[] = []
  for (let i = 0; i < 42; i += 1) {
    const offset = i - firstDow + 1
    const dt = new Date(year, month, offset)
    cells.push({
      iso: formatIsoDate(dt.getFullYear(), dt.getMonth(), dt.getDate()),
      day: dt.getDate(),
      inMonth: offset >= 1 && offset <= daysInMonth
    })
  }
  return cells
}

/** Moves `{ year, month }` backward or forward by one month. */
export function stepMonth(cursor: IYearMonth, delta: -1 | 1): IYearMonth {
  if (delta < 0)
    return cursor.month === 0
      ? { year: cursor.year - 1, month: 11 }
      : { year: cursor.year, month: cursor.month - 1 }
  return cursor.month === 11
    ? { year: cursor.year + 1, month: 0 }
    : { year: cursor.year, month: cursor.month + 1 }
}
