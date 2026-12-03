/**
 * Save as fragment and fragment parameters in the studio: the fragment id is slugged from the
 * English name; saving extracts the selection through `wrap-fragment` mode `extract`; the fragments
 * list, the fragment editor (parameters promoted from the root part's props) and an instance's
 * parameter fields render their test ids; a text parameter is edited in zh and en side by side and
 * is stored as a message, so the generated page can render it: leaving the pair sends both texts,
 * and blanking both removes the instance value.
 */
import { act, createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it } from 'vitest'
import { mounted, mountWindow, unmountWindow, type IWindow } from './jsdom-window.ts'
import {
  buildStructureEditRequest,
  fragmentDraftReady,
  fragmentParamCandidates,
  fragmentParamsWith,
  fragmentParamsWithout,
  fragmentSlug,
  instanceParamRows,
  nextFragmentDraft,
  StudioFragmentEditor,
  StudioFragmentParams,
  StudioFragmentsList,
  type IStudioFragmentParamSet,
  type IUnit
} from '../src/runtime-entry.ts'

afterEach(unmountWindow)

/** Messages unit holding the stored text of the `label` parameter. */
const MESSAGES: IUnit = {
  kind: 'messages',
  id: 'common',
  path: 'messages/common.ts',
  config: {
    locales: {
      zh: { 'orders.currency-toggle.label': '切换币种' },
      en: { 'orders.currency-toggle.label': 'Switch currency' }
    }
  }
}

/** Title of the fragment under test. */
const TITLE = { zh: '币种切换', en: 'Currency switch' }

describe('fragment ids', () => {
  it('slugs the English name into a unit id', () => {
    expect(fragmentSlug('Currency switch')).toBe('currency-switch')
    expect(fragmentSlug('  A/B  test!! ')).toBe('a-b-test')
    expect(fragmentSlug('订单')).toBe('')
  })

  it('prefills the id from the English name until the id is edited', () => {
    /** Empty dialog draft. */
    const empty = { zh: '', en: '', id: '', idEdited: false }
    /** Draft after typing the English name. */
    const named = nextFragmentDraft(empty, 'en', 'Currency switch')
    expect(named.id).toBe('currency-switch')
    /** Draft after editing the id by hand. */
    const edited = nextFragmentDraft(named, 'id', 'money-switch')
    expect(nextFragmentDraft(edited, 'en', 'Currency toggle').id).toBe('money-switch')
  })

  it('is ready to save only with both names and a valid id', () => {
    /** Complete draft. */
    const ok = { zh: '币种切换', en: 'Currency switch', id: 'currency-switch', idEdited: false }
    expect(fragmentDraftReady(ok)).toBe(true)
    expect(fragmentDraftReady({ ...ok, zh: ' ' })).toBe(false)
    expect(fragmentDraftReady({ ...ok, id: 'Currency Switch' })).toBe(false)
    expect(fragmentDraftReady({ ...ok, id: '' })).toBe(false)
  })
})

describe('save as fragment request', () => {
  it('extracts the selected node through wrap-fragment mode extract', () => {
    expect(
      buildStructureEditRequest('orders', 'currency-toggle', [], {
        op: 'save-fragment',
        fragmentId: 'currency-switch',
        title: TITLE
      })
    ).toEqual({
      command: 'wrap-fragment',
      payload: {
        page: 'orders',
        mode: 'extract',
        nodeIds: ['currency-toggle'],
        fragmentId: 'currency-switch',
        title: TITLE
      }
    })
  })

  it('extracts every selected sibling when the node is part of a multi-selection', () => {
    expect(
      buildStructureEditRequest('orders', 'export', ['export', 'reload'], {
        op: 'save-fragment',
        fragmentId: 'order-actions',
        title: TITLE
      })?.payload.nodeIds
    ).toEqual(['export', 'reload'])
    expect(
      buildStructureEditRequest('orders', 'title', ['export', 'reload'], {
        op: 'save-fragment',
        fragmentId: 'order-actions',
        title: TITLE
      })?.payload.nodeIds
    ).toEqual(['title'])
  })
})

describe('fragment parameters', () => {
  /** Prop spec of the root part. */
  const partProps = {
    label: 'string',
    variant: { type: 'string', options: ['default', 'outline'] },
    disabled: 'boolean'
  }

  it('offers the root part props that are not parameters yet, typing text props as text', () => {
    expect(
      fragmentParamCandidates(partProps, { label: { $t: 'orders.toggleCurrency' } }, {})
    ).toEqual([
      { name: 'label', type: 'text' },
      { name: 'variant', type: 'string' },
      { name: 'disabled', type: 'boolean' }
    ])
    expect(fragmentParamCandidates(partProps, {}, { label: 'text' }).map((c) => c.name)).toEqual([
      'variant',
      'disabled'
    ])
  })

  it('adds and removes parameters as the fragment props map', () => {
    expect(fragmentParamsWith(undefined, 'label', 'text')).toEqual({ label: 'text' })
    expect(fragmentParamsWith({ label: 'text' }, 'tone', 'string')).toEqual({
      label: 'text',
      tone: 'string'
    })
    expect(fragmentParamsWithout({ label: 'text', tone: 'string' }, 'label')).toEqual({
      tone: 'string'
    })
    expect(fragmentParamsWithout({ label: 'text' }, 'label')).toBeNull()
  })

  it('lists an instance parameter per fragment prop with its current value', () => {
    expect(
      instanceParamRows(
        { label: 'text', tone: 'string' },
        { label: { $t: 'orders.currency-toggle.label' }, tone: 'muted' },
        [MESSAGES]
      )
    ).toEqual([
      { name: 'label', type: 'text', zh: '切换币种', en: 'Switch currency', value: '' },
      { name: 'tone', type: 'string', zh: '', en: '', value: 'muted' }
    ])
    expect(instanceParamRows(undefined, {}, [MESSAGES])).toEqual([])
  })
})

describe('fragment parts', () => {
  it('lists fragments by localized title', () => {
    const html = renderToStaticMarkup(
      <StudioFragmentsList locale="zh" fragments={[{ id: 'currency-switch', label: '币种切换' }]} />
    )
    expect(html).toContain('data-testid="editor-fragments-list"')
    expect(html).toContain('币种切换')
  })

  it('shows each parameter, an add select and a remove button per parameter', () => {
    const html = renderToStaticMarkup(
      <StudioFragmentEditor
        locale="zh"
        fragmentId="currency-switch"
        label="币种切换"
        params={[{ name: 'label', type: 'text' }]}
        candidates={[{ name: 'variant', type: 'string' }]}
      />
    )
    for (const id of ['fragment-editor', 'fragment-params', 'fragment-param-add'])
      expect(html, id).toContain(`data-testid="${id}"`)
    expect(html).toContain('data-param="label"')
    expect(html).toContain('data-testid="fragment-param-remove"')
  })

  it('edits a text parameter in zh and en side by side and other parameters in one field', () => {
    const html = renderToStaticMarkup(
      <StudioFragmentParams
        locale="zh"
        params={[
          { name: 'label', type: 'text', zh: '切换', en: 'Switch', value: '' },
          { name: 'tone', type: 'string', zh: '', en: '', value: 'muted' }
        ]}
      />
    )
    for (const id of ['fragment-param-label-zh', 'fragment-param-label-en', 'fragment-param-tone'])
      expect(html, id).toContain(`data-testid="${id}"`)
    expect(html).not.toContain('data-testid="fragment-param-tone-zh"')
  })
})

/** Sets the value of input `el` the way React sees typing, then leaves the field. */
function typeInto(win: IWindow, el: HTMLInputElement | null, text: string): void {
  /** Native value setter, so React notices the change. */
  const setter = Object.getOwnPropertyDescriptor(win.HTMLInputElement.prototype, 'value')?.set
  if (setter !== undefined && el !== null) Reflect.apply(setter, el, [text])
  el?.dispatchEvent(new win.Event('input', { bubbles: true }))
}

/** Mounts the parameter fields of a `label` text parameter showing `zh`/`en`; returns the window. */
async function mountTextParam(
  zh: string,
  en: string,
  sets: IStudioFragmentParamSet[]
): Promise<IWindow> {
  const win = mountWindow()
  const { createRoot } = await import('react-dom/client')
  mounted.root = createRoot(win.document.getElementById('root') as HTMLElement)
  act(() =>
    mounted.root?.render(
      createElement(StudioFragmentParams, {
        locale: 'zh',
        params: [{ name: 'label', type: 'text', zh, en, value: '' }],
        onSet: (detail: IStudioFragmentParamSet) => sets.push(detail)
      })
    )
  )
  return win
}

describe('text parameter values', () => {
  it('sends both texts of the pair when the pair is left', async () => {
    /** Values the fields emitted. */
    const sets: IStudioFragmentParamSet[] = []
    const win = await mountTextParam('', '', sets)
    /** Chinese field. */
    const zhField = win.document.querySelector<HTMLInputElement>(
      '[data-testid="fragment-param-label-zh"]'
    )
    act(() => typeInto(win, zhField, '切换币种'))
    act(() => {
      zhField?.dispatchEvent(new win.FocusEvent('focusout', { bubbles: true }))
    })
    expect(sets).toEqual([{ name: 'label', text: { zh: '切换币种', en: '' } }])
  })

  it('removes the instance value when both texts are blanked', async () => {
    /** Values the fields emitted. */
    const sets: IStudioFragmentParamSet[] = []
    const win = await mountTextParam('切换', 'Switch', sets)
    for (const id of ['fragment-param-label-zh', 'fragment-param-label-en']) {
      /** Field to blank. */
      const field = win.document.querySelector<HTMLInputElement>(`[data-testid="${id}"]`)
      act(() => typeInto(win, field, ''))
    }
    act(() => {
      win.document
        .querySelector('[data-testid="fragment-param-label-en"]')
        ?.dispatchEvent(new win.FocusEvent('focusout', { bubbles: true }))
    })
    expect(sets).toEqual([{ name: 'label' }])
  })
})
