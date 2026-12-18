/**
 * Marks of the editor shortcuts shown in menus and tooltips, read from the `editor-keys` rules, so
 * a changed key changes its hints too.
 */
import { defineHelper, ruleValues } from '@migaia/part-host'
import editorKeys from '../rules/editor-keys.ts'

/** Written keys by group and action. */
const KEYS = ruleValues(editorKeys)

/** Marks of keys that are not shown as their own letter. */
const KEY_MARKS: Readonly<Record<string, string>> = {
  arrowup: '↑',
  arrowdown: '↓',
  backspace: '⌫',
  delete: '⌦',
  escape: 'Esc'
}

/** Mark of one written key: `mod+shift+z` is `⇧⌘Z`. */
export function keyMark(written: string): string {
  const names = written.split('+')
  const key = names.at(-1) ?? ''
  /** Modifiers before the key. */
  const held = new Set(names.slice(0, -1))
  const modifiers = `${held.has('alt') ? '⌥' : ''}${held.has('shift') ? '⇧' : ''}${held.has('mod') ? '⌘' : ''}`
  return `${modifiers}${KEY_MARKS[key] ?? key.toUpperCase()}`
}

/** Mark of the first key of each action in `group`. */
function marksOf<G extends Readonly<Record<string, readonly string[]>>>(
  group: G
): Readonly<Record<keyof G, string>> {
  return Object.fromEntries(
    Object.entries(group).map(([action, keys]) => [action, keys[0] ? keyMark(keys[0]) : ''])
  ) as Record<keyof G, string>
}

/** Marks of the node actions, canvas modes, undo and redo, and the browser's own reload. */
export const keyMarks = {
  history: marksOf(KEYS.history),
  node: marksOf(KEYS.node),
  mode: marksOf(KEYS.mode),
  browser: marksOf(KEYS.browser)
}

export default defineHelper({})
