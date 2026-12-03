/**
 * Draft store: holds the active editable page JSON, undo/redo stacks (including atomic i18n catalog
 * undo metadata), selected/hovered node ids, multi-select batch state, and dragged palette part
 * id.
 */
import { defineStore } from '@migaia/part-host'
import type { IPage } from '../types.ts'

/** Reversible metadata for one atomic `set-i18n-text` message catalog edit. */
export type II18nUndoMeta = {
  readonly pageId: string
  /** Node of a node text; absent for a page text (`target.kind: 'page'`). */
  readonly nodeId?: string
  /** Text target; a step text also names its event and the path to the step. */
  readonly target: {
    readonly kind: 'prop' | 'aria' | 'page' | 'step'
    readonly name: string
    readonly event?: string
    readonly path?: readonly (string | number)[]
  }
  readonly key: string
  readonly unitId?: string
  readonly previousValues: Readonly<Record<string, string | null>>
  readonly nextValues: Readonly<Record<string, string | null>>
  readonly previousTarget?: { readonly exists: boolean; readonly value?: unknown }
}

/** Shape of the studio draft store. */
export type IDraftState = {
  readonly page: IPage | undefined
  readonly past: readonly IPage[]
  readonly future: readonly IPage[]
  readonly i18nPast: readonly (II18nUndoMeta | null)[]
  readonly i18nFuture: readonly (II18nUndoMeta | null)[]
  readonly selected: string | undefined
  readonly multiSelectMode: boolean
  readonly selectedIds: readonly string[]
  readonly hovered: string | undefined
  readonly dragPart: string | undefined
}

/** Initial state of the draft store. */
export const initial: IDraftState = {
  page: undefined,
  past: [],
  future: [],
  i18nPast: [],
  i18nFuture: [],
  selected: undefined,
  multiSelectMode: false,
  selectedIds: [],
  hovered: undefined,
  dragPart: undefined
}

export default defineStore({
  scope: 'app',
  initial: 'initial'
})
