/**
 * Layout designer store: whether the custom layout designer is open, which layout it edits, the
 * names typed for it, and the page the editor returns to when the designer closes. While the
 * designer is open, the draft page is the layout tree (`layout:<id>`, or `layout:` before the first
 * save), so the node inspector edits the selected region like any node.
 */
import { defineStore } from '@migaia/part-host'

/** Shape of the layout designer store. */
export type IDesignerState = {
  readonly open: boolean
  /** Saved layout id; empty until the layout is saved. */
  readonly layoutId: string
  readonly nameZh: string
  readonly nameEn: string
  /** Page shown again when the designer closes. */
  readonly returnPageId: string
}

/** Initial state of the layout designer store: closed. */
export const initial: IDesignerState = {
  open: false,
  layoutId: '',
  nameZh: '',
  nameEn: '',
  returnPageId: ''
}

export default defineStore({
  scope: 'app',
  initial: 'initial'
})
