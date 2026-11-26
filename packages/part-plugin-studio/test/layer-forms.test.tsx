import type { IPage, IPartConfig } from '@migaia/part-host'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import {
  BINDING_SOURCE_KINDS,
  buildAriaLayerRows,
  buildBindingFromSource,
  editNodeLayer,
  ERROR_SOURCE,
  PartStudioErrorCode,
  StudioLayerInspector,
  validateStyleHookEntry,
  type IBindingSourceSelection
} from '../src/runtime-entry.ts'

/** Builds a page containing one dialog trigger node with an interactive behavior spec. */
function makeLayerTestPage(): IPage {
  return {
    id: 'settings',
    path: 'pages/settings.json',
    root: {
      id: 'panel',
      part: 'shadcn:dialog',
      behavior: { role: 'dialog', focusTrap: true },
      aria: { 'aria-label': 'Settings dialog' },
      props: { title: 'Settings' },
      style: { '--panel-bg': '#ffffff', '--panel-gap': '12px' }
    }
  }
}

describe('Node layer forms, 10-source binding picker, derived ARIA lock, and style hook validation', () => {
  it('supports editing every node layer in a unified page update', () => {
    /** Baseline settings page. */
    const base = makeLayerTestPage()
    /** Page updated across all 14 editable node layers. */
    const updated = editNodeLayer(base, 'panel', {
      props: { title: 'Account Settings' },
      bind: { title: { store: 'profile', select: 'name' } },
      aria: { 'aria-label': 'Account settings modal' },
      data: { testid: 'settings-dialog' },
      style: { '--panel-bg': '#f8fafc', '--panel-gap': '16px' },
      on: { close: { steps: [{ effect: 'closeSettings' }] } },
      motion: { preset: 'fade', duration: 200 },
      template: { rows: { store: 'profile', select: 'items' }, itemKey: 'id' },
      when: { store: 'profile', select: 'open' },
      hooks: [{ use: 'useWindowSize', as: 'viewport' }],
      boundary: { fallback: 'error-card' },
      form: { model: 'account', engine: 'rhf' },
      context: 'workspace',
      slots: { footer: { id: 'footer-btn', part: 'shadcn:button', props: { label: 'Done' } } }
    })

    expect(updated.root.props?.title).toBe('Account Settings')
    expect(updated.root.bind?.title).toEqual({ store: 'profile', select: 'name' })
    expect(updated.root.aria?.['aria-label']).toBe('Account settings modal')
    expect(updated.root.data?.testid).toBe('settings-dialog')
    expect(updated.root.style?.['--panel-bg']).toBe('#f8fafc')
    expect(updated.root.on?.close).toEqual({ steps: [{ effect: 'closeSettings' }] })
    expect(updated.root.motion).toEqual({ preset: 'fade', duration: 200 })
    expect(updated.root.template?.itemKey).toBe('id')
    expect(updated.root.when).toEqual({ store: 'profile', select: 'open' })
    expect(updated.root.hooks).toEqual([{ use: 'useWindowSize', as: 'viewport' }])
    expect(updated.root.boundary).toEqual({ fallback: 'error-card' })
    expect(updated.root.form).toEqual({ model: 'account', engine: 'rhf' })
    expect(updated.root.context).toBe('workspace')
    expect(updated.root.slots?.footer).toBeDefined()
  })

  it('builds canonical bindings for all 10 data picker sources and renders every source option', () => {
    expect(BINDING_SOURCE_KINDS).toHaveLength(10)
    /** Selections exercising all 10 binding sources. */
    const selections: readonly IBindingSourceSelection[] = [
      { kind: 'store', store: 'orders', select: 'filter' },
      { kind: 'derive', derive: 'visibleOrders', select: 'total' },
      { kind: 'context', context: 'tenant', field: 'currency' },
      { kind: 'resource', resource: 'ordersApi', select: 'data' },
      { kind: 'route', route: 'params.id' },
      { kind: 'env', env: 'viewport.width' },
      { kind: 'media', query: 'dark' },
      { kind: 'hook', hook: 'viewport', field: 'width' },
      { kind: 'field', field: 'email', select: 'error' },
      { kind: 'i18n', key: 'orders.title', args: { count: 3 } }
    ]

    /** Canonical bindings emitted for all 10 sources. */
    const bindings = selections.map((sel) => buildBindingFromSource(sel))
    expect(bindings).toEqual([
      { store: 'orders', select: 'filter' },
      { derive: 'visibleOrders', select: 'total' },
      { context: 'tenant', field: 'currency' },
      { resource: 'ordersApi', select: 'data' },
      { $route: 'params.id' },
      { $env: 'viewport.width' },
      { $env: 'media.dark' },
      { hook: 'viewport', field: 'width' },
      { $field: 'email', select: 'error' },
      { $t: 'orders.title', args: { count: 3 } }
    ])

    /** Inspector HTML showing all 10 source picker options. */
    const html = renderToStaticMarkup(
      <StudioLayerInspector node={makeLayerTestPage().root} selectedSource="store" />
    )
    for (const kind of BINDING_SOURCE_KINDS) {
      expect(html).toContain(`data-binding-source="${kind}"`)
    }
  })

  it('marks behavior-derived ARIA attributes read-only and rejects edits to them', () => {
    /** Dialog node with behavior-derived role and aria-modal. */
    const page = makeLayerTestPage()
    /** Computed ARIA rows for the dialog node. */
    const rows = buildAriaLayerRows(page.root)
    expect(rows.find((r) => r.key === 'role')).toEqual({
      key: 'role',
      value: 'dialog',
      readOnly: true,
      source: 'behavior'
    })
    expect(rows.find((r) => r.key === 'aria-modal')).toEqual({
      key: 'aria-modal',
      value: true,
      readOnly: true,
      source: 'behavior'
    })
    expect(rows.find((r) => r.key === 'aria-label')?.readOnly).toBe(false)

    const html = renderToStaticMarkup(<StudioLayerInspector node={page.root} />)
    expect(html).toContain('data-aria-key="role" data-readonly="true"')
    expect(html).toContain('data-aria-key="aria-modal" data-readonly="true"')

    expect(() => editNodeLayer(page, 'panel', { aria: { role: 'banner' } })).toThrowError(
      expect.objectContaining({
        source: ERROR_SOURCE,
        code: PartStudioErrorCode.patchRejected
      })
    )
  })

  it('validates style hook types and reports inline errors on mismatch', () => {
    /** Part styleHooks declaration requiring color and length values. */
    const partConfig: Pick<IPartConfig, 'styleHooks'> = {
      styleHooks: {
        '--panel-bg': 'color',
        '--panel-gap': 'length'
      }
    }
    /** Mismatched length validation result. */
    const invalid = validateStyleHookEntry('panel', '--panel-gap', 'length', 'not-a-length')
    expect(invalid.ok).toBe(false)
    if (invalid.ok) return

    const html = renderToStaticMarkup(
      <StudioLayerInspector
        node={makeLayerTestPage().root}
        styleErrors={{ '--panel-gap': invalid.message }}
      />
    )
    expect(html).toContain('role="alert"')
    expect(html).toContain('data-style-error="--panel-gap"')

    expect(() =>
      editNodeLayer(makeLayerTestPage(), 'panel', { style: { '--panel-gap': 'wide' } }, partConfig)
    ).toThrowError(
      expect.objectContaining({
        source: ERROR_SOURCE,
        code: PartStudioErrorCode.patchRejected
      })
    )
  })
})
