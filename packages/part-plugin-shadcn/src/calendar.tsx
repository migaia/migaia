/** Tree-shaken `@migaia/part-plugin-shadcn/calendar` component (`shadcn:calendar`). */
import type { ReactNode } from 'react'

/** Calendar date picker component. */
export function Calendar(props: {
  readonly selected?: string
  readonly onSelect?: (date: string) => void
}): ReactNode {
  return (
    <input
      type="date"
      data-slot="calendar"
      value={props.selected ?? ''}
      onChange={(event) => props.onSelect?.(event.target.value)}
    />
  )
}
