/**
 * Fixed parts of the canvas selection toolbar buttons: each action's test id, mark, shortcut, and
 * the message keys of its name and description.
 */
import { defineHelper } from '@migaia/part-host'
import type { studioMessages } from '../messages/studio.ts'

/** Message catalog of one UI locale. */
export type ICatalog = (typeof studioMessages)[keyof typeof studioMessages]

/** Catalog keys holding text, the only ones a tool row names. */
export type ITextKey = {
  [K in keyof ICatalog]: ICatalog[K] extends string ? K : never
}[keyof ICatalog]

/** Fixed parts of one toolbar button. */
export type IToolSpec = {
  readonly action: string
  readonly testId: string
  readonly mark: string
  readonly keys: string
  readonly name: ITextKey
  readonly description: ITextKey
}

/** Structure actions in toolbar order; delete stays last, after the overlay toggle. */
export const TOOLS = {
  moveUp: {
    action: 'move-up',
    testId: 'btn-node-move',
    mark: '↑',
    keys: '⌥↑',
    name: 'moveUp',
    description: 'moveUpDesc'
  },
  moveDown: {
    action: 'move-down',
    testId: 'btn-node-move-down',
    mark: '↓',
    keys: '⌥↓',
    name: 'moveDown',
    description: 'moveDownDesc'
  },
  duplicate: {
    action: 'duplicate',
    testId: 'btn-node-copy',
    mark: '⧉',
    keys: '⌘D',
    name: 'duplicate',
    description: 'duplicateDesc'
  },
  wrap: {
    action: 'wrap-fragment',
    testId: 'btn-node-wrap-fragment',
    mark: '▢',
    keys: '⌘G',
    name: 'wrapAsFragment',
    description: 'wrapFragmentDesc'
  },
  overlay: {
    action: 'overlay-preview',
    testId: 'btn-node-overlay-preview',
    mark: '◫',
    keys: '',
    name: 'overlayPreview',
    description: 'overlayPreviewDesc'
  },
  remove: {
    action: 'delete',
    testId: 'btn-node-delete',
    mark: '×',
    keys: '⌫',
    name: 'deleteNode',
    description: 'deleteNodeDesc'
  }
} as const satisfies Record<string, IToolSpec>

export default defineHelper({})
