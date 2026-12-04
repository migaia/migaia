/**
 * Scope a `shadcn:segmented` control shares with its composed `shadcn:segment` parts: the selected
 * value and the reporter a segment calls with its own value when pressed.
 */
import { createContext } from 'react'

/** Selected value and press reporter of the enclosing segmented control. */
export type ISegmentedScope = {
  readonly value: string
  readonly pick: (value: string) => void
}

/** Scope outside any segmented control: nothing is selected and presses are dropped. */
export const SegmentedScope = createContext<ISegmentedScope>({
  value: '',
  pick: () => undefined
})
