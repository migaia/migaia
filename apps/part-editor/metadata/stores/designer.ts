/**
 * Layout designer store: whether the custom layout designer is open, which layout it edits, the
 * names typed for it, the text typed into its fields, the removal it asks to confirm, and the page
 * the editor returns to when the designer closes. While the designer is open, the draft page is the
 * layout tree (`layout:<id>`, or `layout:` before the first save), so the node inspector edits the
 * selected region like any node.
 */
import { defineStore } from '@migaia/part-host'

/** Removal waiting for the user's confirmation: one region, or a smaller region count. */
export type IDesignerRemoval =
  | { readonly kind: 'delete'; readonly id: string }
  | { readonly kind: 'count'; readonly count: number }

/** Shape of the layout designer store. */
export type IDesignerState = {
  readonly open: boolean
  /** Saved layout id; empty until the layout is saved. */
  readonly layoutId: string
  readonly nameZh: string
  readonly nameEn: string
  /** Page shown again when the designer closes. */
  readonly returnPageId: string
  /** Text typed into a designer field and not committed yet, by field key. */
  readonly fields: Readonly<Record<string, string>>
  /** Removal of regions holding page content, shown in the confirmation dialog; null when none. */
  readonly removal: IDesignerRemoval | null
}

/** Initial state of the layout designer store: closed. */
export const initial: IDesignerState = {
  open: false,
  layoutId: '',
  nameZh: '',
  nameEn: '',
  returnPageId: '',
  fields: {},
  removal: null
}

export default defineStore({
  scope: 'app',
  initial: 'initial'
})
