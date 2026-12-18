/**
 * Global editor shortcuts of the studio shell: undo, redo, the Escape that clears the selection,
 * the node actions and the canvas modes. An Escape that a popup already used to close itself (a
 * select list, a dialog) must not also clear the selection.
 */
import { describe, expect, it } from 'vitest'
import { shellShortcutOf } from '../src/studio-helpers/shell-shortcuts.ts'
import { SHELL_KEYS } from './shell-keys.ts'

/** Key event fields the shell reads, with no modifiers, not handled yet, outside inputs. */
function key(fields: Partial<Parameters<typeof shellShortcutOf>[0]>) {
  return {
    key: '',
    metaKey: false,
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
    defaultPrevented: false,
    editable: false,
    ...fields
  }
}

/** Action the test keys give a key event. */
function actionOf(fields: Parameters<typeof key>[0]): string | undefined {
  return shellShortcutOf(key(fields), SHELL_KEYS)?.action
}

describe('studio shell shortcuts', () => {
  it('maps undo, redo and Escape', () => {
    expect(actionOf({ key: 'z', metaKey: true })).toBe('undo')
    expect(actionOf({ key: 'Z', ctrlKey: true, shiftKey: true })).toBe('redo')
    expect(actionOf({ key: 'Escape' })).toBe('clear')
  })

  it('maps the keys the node menu and the mode list show', () => {
    expect(actionOf({ key: 'Delete' })).toBe('delete')
    expect(actionOf({ key: 'Backspace' })).toBe('delete')
    expect(actionOf({ key: 'ArrowUp', altKey: true })).toBe('move-up')
    expect(actionOf({ key: 'ArrowDown', altKey: true })).toBe('move-down')
    expect(actionOf({ key: 'd', metaKey: true })).toBe('duplicate')
    expect(actionOf({ key: 'g', ctrlKey: true })).toBe('wrap-fragment')
    expect(actionOf({ key: 'v' })).toBe('select')
    expect(actionOf({ key: 'h' })).toBe('drag')
  })

  it('leaves other uses of those keys to the browser', () => {
    for (const fields of [
      { key: 'v', metaKey: true },
      { key: 'h', metaKey: true },
      { key: 'ArrowUp' },
      { key: 'd' },
      { key: 'Backspace', metaKey: true },
      { key: 'Delete', editable: true },
      { key: 'Delete', defaultPrevented: true }
    ])
      expect(actionOf(fields)).toBeUndefined()
  })

  it('ignores keys typed into inputs', () => {
    expect(actionOf({ key: 'Escape', editable: true })).toBeUndefined()
  })

  it('ignores an Escape a popup already handled', () => {
    expect(actionOf({ key: 'Escape', defaultPrevented: true })).toBeUndefined()
  })

  it('follows whatever keys it is given, and has none without them', () => {
    /** Delete moves to the X key; modifiers may be written in any order. */
    const other = {
      ...SHELL_KEYS,
      history: { undo: ['shift+mod+u'], redo: [] },
      node: { delete: ['x'] }
    }
    expect(shellShortcutOf(key({ key: 'x' }), other)).toEqual({ group: 'node', action: 'delete' })
    expect(shellShortcutOf(key({ key: 'Delete' }), other)).toBeUndefined()
    expect(shellShortcutOf(key({ key: 'U', ctrlKey: true, shiftKey: true }), other)?.action).toBe(
      'undo'
    )
    expect(shellShortcutOf(key({ key: 'x' }), undefined)).toBeUndefined()
  })
})
