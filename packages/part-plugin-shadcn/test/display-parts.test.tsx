/**
 * Static display and form parts render the element their props describe: the keys a kbd shows, the
 * tone of a live region, a field error only while there is a message, the date cell address, and
 * the plain form controls with their test ids.
 */
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { ShadcnAspectRatio } from '../src/parts/aspect-ratio/index.tsx'
import buttonPart, { ShadcnButton } from '../src/parts/button/index.tsx'
import { ShadcnCellDate } from '../src/parts/cell-date/index.tsx'
import { ShadcnCheckbox } from '../src/parts/checkbox/index.tsx'
import { ShadcnFieldError } from '../src/parts/field-error/index.tsx'
import { ShadcnKbd } from '../src/parts/kbd/index.tsx'
import { ShadcnLiveRegion } from '../src/parts/live-region/index.tsx'
import { ShadcnMenubar } from '../src/parts/menubar/index.tsx'
import { ShadcnScrollArea } from '../src/parts/scroll-area/index.tsx'
import { ShadcnSeparator } from '../src/parts/separator/index.tsx'
import { ShadcnTextarea } from '../src/parts/textarea/index.tsx'

describe('display parts', () => {
  it('show a button icon before its label, picked from the icon names', () => {
    /** Icon-only button markup. */
    const html = renderToStaticMarkup(h(ShadcnButton, { icon: 'undo', label: 'Undo' }))
    expect(html).toMatch(/^<button[^>]*><svg[^>]*data-slot="icon"[^>]*>.*<\/svg>Undo<\/button>$/)
    expect(renderToStaticMarkup(h(ShadcnButton, { label: 'Save' }))).not.toContain('<svg')
    expect(
      (
        buttonPart as unknown as {
          readonly props: { readonly icon?: { readonly options?: unknown } }
        }
      ).props.icon?.options
    ).toEqual([
      'search',
      'chevrons',
      'chevron-right',
      'close',
      'undo',
      'redo',
      'info',
      'plus',
      'trash',
      'back',
      'dashboard',
      'users',
      'sliders',
      'palette',
      'logic',
      'layout',
      'languages',
      'audit',
      'settings',
      'projects',
      'map',
      'box',
      'package',
      'database',
      'rocket',
      'history',
      'org',
      'user',
      'shield',
      'logout',
      'open',
      'panel'
    ])
  })

  it('draw the info, plus and trash glyphs', () => {
    for (const name of ['info', 'plus', 'trash']) {
      expect(renderToStaticMarkup(h(ShadcnButton, { icon: name, label: name })), name).toContain(
        'data-slot="icon"'
      )
    }
  })

  it('show the keys of a kbd', () => {
    expect(renderToStaticMarkup(h(ShadcnKbd, { keys: '⌘K', testId: 'k' }))).toMatch(
      /^<kbd data-slot="kbd"[^>]*data-testid="k"[^>]*>⌘K<\/kbd>$/
    )
  })

  it('announce errors as alerts and other messages as status', () => {
    expect(
      renderToStaticMarkup(h(ShadcnLiveRegion, { message: 'Failed', tone: 'error' }))
    ).toContain('role="alert"')
    /** Status markup without a message. */
    const idle = renderToStaticMarkup(h(ShadcnLiveRegion, {}))
    expect([idle.includes('role="status"'), idle.includes('sr-only')]).toEqual([true, true])
  })

  it('render a field error only while it has a message, under its error id', () => {
    expect(renderToStaticMarkup(h(ShadcnFieldError, {}))).toBe('')
    expect(
      renderToStaticMarkup(h(ShadcnFieldError, { message: 'Required', errorId: 'e1' }))
    ).toMatch(/^<p id="e1"[^>]*>Required<\/p>$/)
  })

  it('address a date cell by its row and column', () => {
    /** Date cell markup. */
    const html = renderToStaticMarkup(
      h(ShadcnCellDate, { rowKey: 7, column: 'due', value: '2026-01-02' })
    )
    expect(html).toContain('type="date"')
    expect(html).toContain('data-row-key="7"')
    expect(html).toContain('data-column="due"')
    expect(html).toContain('value="2026-01-02"')
  })

  it('render the plain controls with their test ids', () => {
    expect(
      [
        renderToStaticMarkup(h(ShadcnCheckbox, { checked: true, testId: 'c' })),
        renderToStaticMarkup(h(ShadcnTextarea, { value: 'Hi', rows: 3, testId: 't' })),
        renderToStaticMarkup(h(ShadcnSeparator, { orientation: 'vertical', testId: 's' })),
        renderToStaticMarkup(h(ShadcnScrollArea, { testId: 'a' }, h('i', null, 'x'))),
        renderToStaticMarkup(h(ShadcnAspectRatio, { ratio: 2, testId: 'r' }, h('i', null, 'y')))
      ].map((html) => /data-testid="([a-z])"/.exec(html)?.[1])
    ).toEqual(['c', 't', 's', 'a', 'r'])
  })

  it('render one trigger per menubar menu', () => {
    /** Menubar markup. */
    const html = renderToStaticMarkup(
      h(ShadcnMenubar, {
        menus: [
          { label: 'File', items: [{ value: 'new', label: 'New' }] },
          { label: 'Edit', items: [] }
        ],
        testId: 'm'
      })
    )
    expect(html).toContain('data-testid="m"')
    expect([html.includes('>File<'), html.includes('>Edit<')]).toEqual([true, true])
  })
})
