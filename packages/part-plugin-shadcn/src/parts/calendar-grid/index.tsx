/**
 * Shadcn calendar grid part (`shadcn:calendar-grid`): the seven-column grid of the enclosing
 * `shadcn:calendar`, holding `shadcn:calendar-weekday` labels and `shadcn:calendar-day` days.
 */
import type { ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnCalendarGrid`. */
type IShadcnCalendarGridProps = {
  readonly testId?: string
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnCalendarGrid',
  container: true,
  props: { className: 'string', testId: 'string' },
  events: [],
  editor: {
    preview: { parents: [{ part: 'shadcn:calendar' }] },
    category: 'form',
    title: { zh: '日期网格', en: 'Day grid' },
    label: 'Day grid',
    description: {
      zh: '每行七天的日期网格，放星期标签和日期',
      en: 'Seven-column grid holding weekday labels and days.'
    },
    examples: [{ className: 'gap-0.5', testId: 'shadcn-calendar-grid' }]
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Seven-column grid spanning the calendar width. */
export function ShadcnCalendarGrid(props: IShadcnCalendarGridProps) {
  return (
    <div
      data-slot="calendar-grid"
      className={`col-span-3 grid grid-cols-7 gap-1 text-center text-[11px] ${props.className ?? ''}`}
      style={props.style}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
    >
      {props.children}
    </div>
  )
}
