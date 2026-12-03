/**
 * Shared inputs of the step editor components: the event being edited, the project units the
 * argument controls offer, and the callbacks that leave the editor (message text and code
 * editing).
 */
import type { IUnit } from '../../studio-helpers/types.ts'

/** Path from an event's chain to one step, such as `['steps', 0, 'then', 1]`. */
export type IStepPath = readonly (string | number)[]

/** A text argument edit: written as a message through `set-i18n-text` with a step target. */
export type IStepTextDetail = {
  readonly kind: 'step'
  readonly event: string
  readonly path: IStepPath
  readonly name: string
  readonly zh: string
  readonly en: string
}

/** Request to edit a unit's source inline. */
export type IEditCodeDetail = {
  readonly kind: 'effect'
  readonly id: string
}

/** Inputs every step row and argument control shares. */
export type IStepEditContext = {
  readonly event: string
  readonly effects: readonly IUnit[]
  readonly stores: readonly IUnit[]
  readonly resources: readonly IUnit[]
  readonly messageUnits: readonly IUnit[]
  readonly storeShapes: Readonly<Record<string, readonly string[]>>
  readonly locale: 'en' | 'zh'
  readonly readOnly: boolean
  readonly onText?: (detail: IStepTextDetail) => void
  readonly onEditCode?: (detail: IEditCodeDetail) => void
  /** Moves step `from` of the list at `path` to index `to` of the same list. */
  readonly onMove?: (path: IStepPath, from: number, to: number) => void
}

/** Drag data type carrying `<list key>|<index>` of a dragged step. */
export const STEP_DRAG_TYPE = 'application/x-part-step'
