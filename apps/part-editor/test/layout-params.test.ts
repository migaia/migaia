/**
 * A layout declares the props a page passes it. The page settings panel lists those props for the
 * picked layout with the value the page passes (`layoutProps`), and a typed value is written back
 * with the prop's type: a number as a number, a switch as true or false. A blank value removes the
 * prop, and removing the last one removes `layoutProps`. A value bound to data is shown as bound
 * and is not typed over.
 */
import { describe, expect, it } from 'vitest'
import { computeLayoutParamsView } from '../metadata/derives/layout-params-view.ts'
import {
  layoutDraftAfterWrite,
  normalizePageSettingsChange
} from '../metadata/helpers/page-settings-patch.ts'
import type { ILayoutParamDraft } from '../metadata/stores/ui.ts'
import type { IPage, IState } from '../metadata/types.ts'
import { readComposed } from '../../part-console/test/composed-metadata.ts'

/** Project with a `shell` layout declaring four props. */
const STATE = {
  units: [
    {
      kind: 'layout',
      id: 'shell',
      path: 'layouts/shell',
      config: {
        kind: 'layout',
        props: {
          heading: 'string',
          compact: 'boolean',
          columns: { type: 'number' },
          user: 'string'
        }
      }
    }
  ],
  storeShapes: {}
} as unknown as IState

/** Page on the shell layout passing a heading and a bound user. */
const PAGE = {
  id: 'orders',
  route: '/orders',
  layout: 'shell',
  layoutProps: { heading: 'Orders', user: { store: 'session', select: 'name' } },
  root: { id: 'root', part: 'shadcn:stack' }
} as unknown as IPage

/** Nothing typed. */
const NO_DRAFT: ILayoutParamDraft = { pageId: '', name: '', base: '', text: '' }

/** Page settings view of `page` in English with `draft` typed. */
function view(page: IPage, draft: ILayoutParamDraft = NO_DRAFT) {
  return computeLayoutParamsView({
    draft: { page },
    project: { state: STATE },
    ui: { locale: 'en', layoutParamDraft: draft }
  })
}

describe('layout params', () => {
  it('lists the props of the picked layout with the values the page passes', () => {
    expect(view(PAGE).rows).toEqual([
      {
        key: 'heading',
        name: 'heading',
        type: 'string',
        value: 'Orders',
        stored: 'Orders',
        bound: false,
        placeholder: ''
      },
      {
        key: 'compact',
        name: 'compact',
        type: 'boolean',
        value: '',
        stored: '',
        bound: false,
        placeholder: 'true / false'
      },
      {
        key: 'columns',
        name: 'columns',
        type: 'number',
        value: '',
        stored: '',
        bound: false,
        placeholder: ''
      },
      {
        key: 'user',
        name: 'user',
        type: 'string',
        value: '',
        stored: '',
        bound: true,
        placeholder: 'Set from data'
      }
    ])
    expect(view({ ...PAGE, layout: undefined } as unknown as IPage).rows).toEqual([])
  })

  it('shows the typed value over the stored one until the stored one changes', () => {
    /** Draft typed over the stored heading. */
    const typed = { pageId: 'orders', name: 'heading', base: 'Orders', text: 'All orders' }
    expect(view(PAGE, typed).rows[0]?.value).toBe('All orders')
    expect(view(PAGE, { ...typed, base: 'Old' }).rows[0]?.value).toBe('Orders')
    expect(view(PAGE, { ...typed, pageId: 'other' }).rows[0]?.value).toBe('Orders')
    expect(
      layoutDraftAfterWrite(typed, { op: 'field', field: 'layoutProps', value: null })
    ).toEqual(NO_DRAFT)
    expect(layoutDraftAfterWrite(typed, { op: 'field', field: 'route', value: '/x' })).toBe(typed)
  })

  it('writes a typed value with its type, and removes blank ones', () => {
    expect(
      normalizePageSettingsChange(
        { op: 'layout-param', name: 'columns', type: 'number', value: ' 3 ' },
        PAGE
      )
    ).toEqual({
      op: 'field',
      field: 'layoutProps',
      value: { heading: 'Orders', user: { store: 'session', select: 'name' }, columns: 3 }
    })
    expect(
      normalizePageSettingsChange(
        { op: 'layout-param', name: 'compact', type: 'boolean', value: 'true' },
        PAGE
      )
    ).toMatchObject({ value: { compact: true } })
    // A switch takes the words people type for on and off in either language.
    for (const [typed, on] of [
      ['是', true],
      ['Yes', true],
      ['false', false],
      ['否', false]
    ] as const) {
      expect(
        normalizePageSettingsChange(
          { op: 'layout-param', name: 'compact', type: 'boolean', value: typed },
          PAGE
        )
      ).toMatchObject({ value: { compact: on } })
    }
    expect(
      normalizePageSettingsChange(
        { op: 'layout-param', name: 'heading', type: 'string', value: ' ' },
        PAGE
      )
    ).toEqual({
      op: 'field',
      field: 'layoutProps',
      value: { user: { store: 'session', select: 'name' } }
    })
    /** Page passing only a heading. */
    const single = { ...PAGE, layoutProps: { heading: 'Orders' } } as unknown as IPage
    expect(
      normalizePageSettingsChange(
        { op: 'layout-param', name: 'heading', type: 'string', value: '' },
        single
      )
    ).toEqual({ op: 'field', field: 'layoutProps', value: null })
  })

  it('is edited in the page settings panel, a bound value read-only', () => {
    /** Editor page source. */
    const source = readComposed(new URL('../metadata/pages/editor.json', import.meta.url))
    expect(source).toContain('"derive": "layout-params-view"')
    expect(source).toContain('"op": "layout-param"')
  })
})
