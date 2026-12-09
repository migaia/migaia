/** Puts the toast that reports how an editor action ended into the UI state. */
import { defineHelper } from '@migaia/part-host'
import type { IEditorToast } from '../stores/ui.ts'

/** `state` with a new toast of `tone` saying `message`, numbered after the previous one. */
export function withToast<T extends object>(
  state: T,
  tone: IEditorToast['tone'],
  message: string
): T {
  /** Toast shown before this one, when there is one. */
  const previous = (state as { readonly toast?: IEditorToast }).toast
  return { ...state, toast: { seq: (previous?.seq ?? 0) + 1, tone, message } }
}

export default defineHelper({})
