/**
 * Open state and chosen-label target shared by a `shadcn:select` root and the parts inside it. A
 * closed Radix Select still builds every option (in a detached fragment) so its trigger can show
 * the chosen text; a page with many selects pays for every option on first render. Instead the root
 * tracks whether the list is open, the content part mounts the Radix list only while open, and the
 * option whose value is chosen writes its text into the trigger through a portal.
 */
import { createContext, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

/** What the trigger, content and options of one select read from their root. */
export type ISelectState = {
  /** True while the option list is open. */
  readonly open: boolean
  /** Chosen value; empty while nothing is chosen. */
  readonly value: string
  /** Element inside the trigger that shows the chosen option's text; null until mounted. */
  readonly labelNode: HTMLElement | null
  /** Records the trigger's label element; the trigger passes it as a ref. */
  readonly setLabelNode: (node: HTMLElement | null) => void
}

/** State outside any select: closed, nothing chosen, no label target. */
export const SelectState = createContext<ISelectState>({
  open: false,
  value: '',
  labelNode: null,
  setLabelNode: () => undefined
})

/**
 * The text of option `value` placed into the trigger's label element when that option is chosen;
 * null for any other option, and while the trigger has not mounted its label element.
 */
export function chosenLabel(state: ISelectState, value: string, text: ReactNode): ReactNode {
  if (state.labelNode === null || value === '' || value !== state.value) return null
  return createPortal(text, state.labelNode)
}
