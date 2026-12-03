/**
 * Global editor shortcuts of the studio shell: undo, redo and the Escape that clears the selection.
 * An Escape that a popup already used to close itself (a select list, a dialog) must not also clear
 * the selection.
 */
import { describe, expect, it } from 'vitest'
import { shellShortcutOf } from '../src/parts/shell/index.tsx'

/** Key event fields the shell reads, with no modifiers, not handled yet, outside inputs. */
function key(fields: Partial<Parameters<typeof shellShortcutOf>[0]>) {
  return {
    key: '',
    metaKey: false,
    ctrlKey: false,
    shiftKey: false,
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

  it('ignores keys typed into inputs', () => {
    expect(shellShortcutOf(key({ key: 'Escape', editable: true }))).toBeUndefined()
  })

  it('ignores an Escape a popup already handled', () => {
    expect(shellShortcutOf(key({ key: 'Escape', defaultPrevented: true }))).toBeUndefined()
  })
})
