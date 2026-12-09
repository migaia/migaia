/** Toast stack projection: the toast of the last reported editor action, while it is not dismissed. */
import { defineDerive } from '@migaia/part-host'
import type { IEditorToast } from '../stores/ui.ts'

/** How long a toast stays: done reports go sooner than refusals, which need reading. */
const TOAST_MS = { ok: 4000, danger: 6000 } as const

/** Toast stack view model: no item, or the current toast. */
export function computeToastView(stores: { readonly ui: { readonly toast: IEditorToast } }) {
  const { toast } = stores.ui
  if (toast.seq === 0) return { toasts: [] }
  return {
    toasts: [
      {
        id: String(toast.seq),
        tone: toast.tone,
        message: toast.message,
        durationMs: TOAST_MS[toast.tone]
      }
    ]
  }
}

export default defineDerive({ reads: ['ui.toast'], compute: 'computeToastView' })
