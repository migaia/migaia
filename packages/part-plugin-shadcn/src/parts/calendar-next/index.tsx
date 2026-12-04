/**
 * Shadcn calendar step part (`shadcn:calendar-next`): asks the enclosing `shadcn:calendar` to show
 * the month after the current one.
 */
import { useContext } from 'react'
import { ChevronRight } from 'lucide-react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'
import { CalendarScope } from '../../calendar-scope.ts'

/** Props accepted by `ShadcnCalendarNext`. */
type IShadcnCalendarNextProps = {
  readonly ariaLabel?: string
  readonly testId?: string
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnCalendarNext',
  props: { ariaLabel: 'string', className: 'string', testId: 'string' },
  events: [],
  editor: {
    preview: { parents: [{ part: 'shadcn:calendar' }] },
    category: 'form',
    title: { zh: '下个月', en: 'Next month' },
    label: 'Next month',
    description: { zh: '切换到下个月', en: 'Shows the month after.' },
    examples: [
      {
        ariaLabel: { zh: '下个月', en: 'Next month' },
        className: 'size-8',
        testId: 'shadcn-calendar-next'
      }
    ],
    dropConstraints: { maxChildren: 0 }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Square arrow button stepping the shown month. */
export function ShadcnCalendarNext(props: IShadcnCalendarNextProps) {
  /** Enclosing calendar. */
  const scope = useContext(CalendarScope)
  return (
    <button
      type="button"
      data-slot="calendar-next"
      aria-label={props.ariaLabel}
      disabled={scope.disabled}
      className={`inline-flex size-7 items-center justify-center rounded-md border hover:bg-accent disabled:opacity-50 ${props.className ?? ''}`}
      style={props.style}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
      onClick={() => scope.step(1)}
    >
      <ChevronRight aria-hidden className="size-4" />
    </button>
  )
}
