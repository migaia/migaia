/**
 * Global editor shortcuts of the studio shell: undo, redo, the Escape that clears the selection,
 * the node actions and the canvas modes. An Escape that a popup already used to close itself (a
 * select list, a dialog) must not also clear the selection.
 */
import { describe, expect, it } from 'vitest'
import { shellShortcutOf } from '../src/studio-helpers/shell-shortcuts.ts'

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

describe('studio shell shortcuts', () => {
  it('maps undo, redo and Escape', () => {
    expect(shellShortcutOf(key({ key: 'z', metaKey: true }))).toBe('undo')
    expect(shellShortcutOf(key({ key: 'Z', ctrlKey: true, shiftKey: true }))).toBe('redo')
    expect(shellShortcutOf(key({ key: 'Escape' }))).toBe('escape')
  })

  it('maps the keys the node menu and the mode list show', () => {
    expect(shellShortcutOf(key({ key: 'Delete' }))).toBe('delete')
    expect(shellShortcutOf(key({ key: 'Backspace' }))).toBe('delete')
    expect(shellShortcutOf(key({ key: 'ArrowUp', altKey: true }))).toBe('move-up')
    expect(shellShortcutOf(key({ key: 'ArrowDown', altKey: true }))).toBe('move-down')
    expect(shellShortcutOf(key({ key: 'd', metaKey: true }))).toBe('duplicate')
    expect(shellShortcutOf(key({ key: 'g', ctrlKey: true }))).toBe('wrap-fragment')
    expect(shellShortcutOf(key({ key: 'v' }))).toBe('select')
    expect(shellShortcutOf(key({ key: 'h' }))).toBe('drag')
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
      expect(shellShortcutOf(key(fields))).toBeUndefined()
  })

  it('ignores keys typed into inputs', () => {
    expect(shellShortcutOf(key({ key: 'Escape', editable: true }))).toBeUndefined()
  })

  it('ignores an Escape a popup already handled', () => {
    expect(shellShortcutOf(key({ key: 'Escape', defaultPrevented: true }))).toBeUndefined()
  })
})
