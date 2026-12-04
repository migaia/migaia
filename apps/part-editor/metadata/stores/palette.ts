/**
 * Palette store: the parts the user starred and the parts dragged most recently, kept in local
 * storage so the palette favourites and recent filters survive a reload.
 */
import { defineStore } from '@migaia/part-host'

/** Shape of the palette store. */
export type IPaletteState = {
  /** Starred part ids, newest first, at most 24. */
  readonly favourites: readonly string[]
  /** Dragged part ids, most recent first, at most 12. */
  readonly recent: readonly string[]
}

/** Initial state: nothing starred or dragged. */
export const initial: IPaletteState = { favourites: [], recent: [] }

export default defineStore({
  scope: 'app',
  initial: 'initial',
  persist: { storage: 'local', version: 1 }
})
