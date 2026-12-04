/**
 * Shadcn calendar step part (`shadcn:calendar-previous`): asks the enclosing `shadcn:calendar` to
 * show the month before the current one.
 */
import { useContext } from 'react'
import { ChevronLeft } from 'lucide-react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'
import { CalendarScope } from '../../calendar-scope.ts'

/** Props accepted by `ShadcnCalendarPrevious`. */
type IShadcnCalendarPreviousProps = {
  readonly ariaLabel?: string
  readonly testId?: string
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnCalendarPrevious',
  props: { ariaLabel: 'string', className: 'string', testId: 'string' },
  events: [],
  editor: {
    preview: { parents: [{ part: 'shadcn:calendar' }] },
    category: 'form',
    title: { zh: '上个月', en: 'Previous month' },
    label: 'Previous month',
    description: { zh: '切换到上个月', en: 'Shows the month before.' },
    examples: [
      {
        ariaLabel: { zh: '上个月', en: 'Previous month' },
        className: 'size-8',
        testId: 'shadcn-calendar-previous'
      }
    ],
    dropConstraints: { maxChildren: 0 }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Square arrow button stepping the shown month. */
export function ShadcnCalendarPrevious(props: IShadcnCalendarPreviousProps) {
  /** Enclosing calendar. */
  const scope = useContext(CalendarScope)
  return (
    <button
      type="button"
      data-slot="calendar-previous"
      aria-label={props.ariaLabel}
      disabled={scope.disabled}
      className={`inline-flex size-7 items-center justify-center rounded-md border hover:bg-accent disabled:opacity-50 ${props.className ?? ''}`}
      style={props.style}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
      onClick={() => scope.step(-1)}
    >
      <ChevronLeft aria-hidden className="size-4" />
    </button>
  )
}
