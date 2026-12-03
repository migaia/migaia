/** Fragment store: the fragment open in the fragment editor. */
import { defineStore } from '@migaia/part-host'

/** Shape of the fragment store. */
export type IFragmentState = {
  /** Id of the open fragment; absent while none is open. */
  readonly id?: string
}

/** Initial state: no fragment open. */
export const initial: IFragmentState = {}

export default defineStore({
  scope: 'app',
  initial: 'initial'
})
