/** Shortcut keys the shell tests bind, in the form a rules unit hands them to the shell. */
import type { IShellKeys } from '../src/studio-helpers/shell-shortcuts.ts'

/** One key or two per action. */
export const SHELL_KEYS: IShellKeys = {
  history: { undo: ['mod+z'], redo: ['mod+shift+z'] },
  selection: { clear: ['escape'] },
  node: {
    'move-up': ['alt+arrowup'],
    'move-down': ['alt+arrowdown'],
    duplicate: ['mod+d'],
    'wrap-fragment': ['mod+g'],
    delete: ['backspace', 'delete']
  },
  mode: { select: ['v'], drag: ['h'] },
  ownKeysInside: '[role="dialog"]'
}
