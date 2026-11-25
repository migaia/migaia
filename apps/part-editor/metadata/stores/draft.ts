/**
 * Draft store: holds the active editable page JSON, undo/redo stacks,
 * selected/hovered node ids, multi-select batch state, and currently dragged palette part id.
 */
import { defineStore } from '@migaia/part-host'
import type { IPage } from '../types.ts'

/** Shape of the studio draft store. */
export type IDraftState = {
  readonly page: IPage | undefined
  readonly past: readonly IPage[]
  readonly future: readonly IPage[]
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
