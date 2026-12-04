/**
 * Behaviour store: the unit open in the inline behaviour code panel (its source, the text being
 * edited, path, context type and source link) and the refusal of its last save or read.
 */
import { defineStore } from '@migaia/part-host'

/** A refused save: host error code and message. */
export type IBehaviourError = {
  readonly code?: string
  readonly message: string
}

/** Shape of the behaviour store. */
export type IBehaviourState = {
  /** True once a unit is loaded into the panel. */
  readonly open: boolean
  readonly kind?: string
  readonly id?: string
  /** Localized title of the unit. */
  readonly label?: string
  readonly path?: string
  /** Saved source of the unit. */
  readonly source?: string
  /** Text being edited in the panel; the saved source until the user types, again after revert. */
  readonly draft?: string
  readonly types?: string
  readonly sourceUrl?: string
  /** Refusal of the last save or read; null once revert clears it, absent when there is none. */
  readonly error?: IBehaviourError | null
}

/** Initial state: no unit open. */
export const initial: IBehaviourState = { open: false }

export default defineStore({
  scope: 'app',
  initial: 'initial'
})
