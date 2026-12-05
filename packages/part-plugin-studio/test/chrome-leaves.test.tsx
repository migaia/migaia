/**
 * Hand-written chrome leaves of the editor: `StudioShell` maps window keys to undo, redo and escape
 * outside editable fields and dispatches them; `StudioToolbar` is a header with the brand mark
 * before its children; `StudioTemplateBanner` names the table whose column template is open and
 * selects it on "back"; `StudioLayerKvRow` shows a bound value as a badge, edits a plain value and
 * removes the entry, and does nothing while read-only.
 */
import { act, createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it } from 'vitest'
import { mounted, mountWindow, unmountWindow } from './jsdom-window.ts'
import type { ILayerKvRow } from '../src/helpers/types.ts'
import { StudioLayerKvRow } from '../src/parts/layer-kv-row/index.tsx'
import { shellShortcutOf, StudioShell } from '../src/parts/shell/index.tsx'
import { StudioTemplateBanner } from '../src/parts/template-banner/index.tsx'
import { StudioToolbar } from '../src/parts/toolbar/index.tsx'

afterEach(unmountWindow)

/** Key event fields with no modifier, outside an editable field. */
const KEY = {
  key: 'z',
  metaKey: false,
  ctrlKey: false,
  shiftKey: false,
  defaultPrevented: false,
  editable: false
}

describe('StudioShell', () => {
  it('maps undo, redo and escape keys, and ignores them in editable fields', () => {
    expect(shellShortcutOf({ ...KEY, metaKey: true })).toBe('undo')
    expect(shellShortcutOf({ ...KEY, ctrlKey: true, shiftKey: true })).toBe('redo')
    expect(shellShortcutOf({ ...KEY, key: 'Escape' })).toBe('escape')
    expect(shellShortcutOf({ ...KEY, key: 'Escape', defaultPrevented: true })).toBeUndefined()
    expect(shellShortcutOf({ ...KEY, metaKey: true, editable: true })).toBeUndefined()
    expect(shellShortcutOf(KEY)).toBeUndefined()
  })

  it('dispatches the window shortcut to its event while mounted', async () => {
    const win = mountWindow()
    const { createRoot } = await import('react-dom/client')
    /** Shortcuts the shell reported. */
    const seen: string[] = []
    mounted.root = createRoot(win.document.getElementById('root') as HTMLElement)
    act(() =>
      mounted.root?.render(
        createElement(StudioShell, {
          onUndo: () => seen.push('undo'),
          onRedo: () => seen.push('redo'),
          onEscape: () => seen.push('escape')
        })
      )
    )
    act(() => {
      win.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'z', metaKey: true }))
      win.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape' }))
    })
    expect(seen).toEqual(['undo', 'escape'])
  })
})

describe('StudioToolbar', () => {
  it('renders a header with the brand mark before its children', () => {
    /** Toolbar markup. */
    const html = renderToStaticMarkup(createElement(StudioToolbar, null, 'tools'))
    expect(html.startsWith('<header')).toBe(true)
    expect(html.indexOf('<svg')).toBeGreaterThan(-1)
    expect(html.indexOf('<svg')).toBeLessThan(html.indexOf('tools'))
  })
})

describe('StudioTemplateBanner', () => {
  it('names the table and selects it on back; renders nothing without a table', async () => {
    expect(renderToStaticMarkup(createElement(StudioTemplateBanner, {}))).toBe('')
    const win = mountWindow()
    const { createRoot } = await import('react-dom/client')
    /** Selections the banner reported. */
    const selected: unknown[] = []
    mounted.root = createRoot(win.document.getElementById('root') as HTMLElement)
    act(() =>
      mounted.root?.render(
        createElement(StudioTemplateBanner, {
          ownerTableId: 'orders-table',
          hintLabel: 'Template inside',
          backLabel: 'Back',
          onSelectNode: (detail: unknown) => selected.push(detail)
        })
      )
    )
    expect(win.document.querySelector('code')?.textContent).toBe('orders-table')
    act(() => win.document.querySelector('button')?.click())
    expect(selected).toEqual([{ id: 'orders-table', scroll: true }])
  })
})

describe('StudioLayerKvRow', () => {
  it('shows a bound value as a badge instead of an input', () => {
    /** Row markup of a bound style entry. */
    const html = renderToStaticMarkup(
      createElement(StudioLayerKvRow, {
        item: {
          kind: 'style',
          key: 'color',
          label: 'color',
          isBinding: true,
          displayValue: '$store.theme'
        }
      })
    )
    expect(html).toContain('$store.theme')
    expect(html).not.toContain('<input')
  })

  it('removes an aria entry, and does nothing while read-only', async () => {
    const win = mountWindow()
    const { createRoot } = await import('react-dom/client')
    /** Patches the row emitted. */
    const patches: unknown[] = []
    /** Aria entry of the row. */
    const item: ILayerKvRow = {
      kind: 'aria',
      key: 'describedby',
      label: 'describedby',
      isBinding: false,
      displayValue: 'hint'
    }
    mounted.root = createRoot(win.document.getElementById('root') as HTMLElement)
    act(() =>
      mounted.root?.render(
        createElement(StudioLayerKvRow, { item, onPatch: (patch: unknown) => patches.push(patch) })
      )
    )
    act(() => win.document.querySelector('button')?.click())
    act(() =>
      mounted.root?.render(
        createElement(StudioLayerKvRow, {
          item,
          readOnly: true,
          onPatch: (patch: unknown) => patches.push(patch)
        })
      )
    )
    act(() => win.document.querySelector('button')?.click())
    expect(patches).toEqual([{ op: 'remove-aria', name: 'describedby', immediate: true }])
  })
})
