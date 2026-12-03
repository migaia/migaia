/**
 * Addendum 20 §1 Proof Test: builds all 3 reference pages using ONLY Studio editor edit operations
 * (`insertNodeIntoParent`, `applyResponsivePatch`, `applyNodeStatePatch`, `applyPageSettingsPatch`,
 * `generateModelFormNode`, `generateTableColumnsFromModel`) and verifies generated metadata + CSS.
 */
import { emitProjectNodeStylesCss, type IProject } from '@migaia/part-host'
import { TooltipProvider } from '@migaia/part-plugin-shadcn/ui/tooltip'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import {
  applyNodeStatePatch,
  applyPageSettingsPatch,
  applyResponsivePatch,
  buildVscodeFileUrl,
  EVENT_CHAIN_STEP_PALETTE,
  generateModelFormNode,
  generateTableColumnsFromModel,
  insertNodeIntoParent,
  StudioExpressiveInspector,
  StudioPageSettingsPanel,
  type IExpressivePage,
  type IModelFieldSpec
} from '../src/runtime-entry.ts'

/** Shared product model schema used by reference pages 1 and 2. */
const PRODUCT_FIELDS: readonly IModelFieldSpec[] = [
  { name: 'sku', type: 'string', label: 'SKU', required: true },
  { name: 'name', type: 'string', label: 'Product Name', required: true },
  { name: 'price', type: 'number', label: 'Price', required: true },
  { name: 'status', type: 'enum', label: 'Status', options: ['draft', 'active', 'archived'] },
  { name: 'featured', type: 'boolean', label: 'Featured' }
]

/** Builds a minimal `IProject` wrapper for running `emitProjectNodeStylesCss`. */
function wrapAsProject(pages: readonly IExpressivePage[]): IProject {
  return {
    root: '/virtual/ref-app',
    pages: pages.map((p) => ({
      id: p.id,
      route: p.route ?? '/',
      path: `pages/${p.id}.json`,
      root: p.root
    })),
    units: new Map(),
    fragments: new Map(),
    storeShapes: new Map(),
    plugins: []
  } as unknown as IProject
}

describe('Addendum 20 §1 Expressiveness Proof (3 reference pages via editor edit ops)', () => {
  it('builds Reference Page 1: product list + filters + table + pagination + detail dialog', () => {
    let page: IExpressivePage = {
      id: 'products',
      root: { id: 'products-root', part: 'shadcn:stack', props: { direction: 'column', gap: '4' } }
    }
    page = applyPageSettingsPatch(page, {
      route: '/products',
      title: 'Products',
      description: 'Catalog product inventory',
      guard: 'auth',
      layout: 'app-shell',
      stores: ['filters', 'selection'],
      onMount: 'load-products'
    })
    page = insertNodeIntoParent(page, 'products-root', {
      id: 'filter-bar',
      part: 'shadcn:stack',
      props: { direction: 'row', gap: '2' },
      children: [
        {
          id: 'search-input',
          part: 'shadcn:input',
          bind: { value: { store: 'filters', select: 'query' } }
        },
        {
          id: 'status-filter',
          part: 'shadcn:select',
          bind: { value: { store: 'filters', select: 'status' } }
        }
      ]
    })
    page = insertNodeIntoParent(page, 'products-root', {
      id: 'products-table',
      part: 'shadcn:data-table',
      props: { columns: generateTableColumnsFromModel(PRODUCT_FIELDS) },
      bind: { rows: { derive: 'visible-products' } }
    })
    page = insertNodeIntoParent(page, 'products-root', {
      id: 'products-pager',
      part: 'shadcn:pagination',
      bind: { page: { store: 'filters', select: 'page' } }
    })
    page = insertNodeIntoParent(
      page,
      'products-root',
      {
        id: 'detail-dialog',
        part: 'shadcn:dialog',
        props: { title: 'Product Detail' },
        bind: { open: { store: 'selection', select: 'detailOpen' } }
      },
      'content'
    )
    page = applyNodeStatePatch(page, 'products-table', 'loading', {
      style: { opacity: '0.5' }
    })

    expect(page.route).toBe('/products')
    expect(page.guard).toBe('auth')
    expect(page.onMount).toBe('load-products')
    expect(page.root.children?.map((c) => c.id)).toEqual([
      'filter-bar',
      'products-table',
      'products-pager',
      'detail-dialog'
    ])
    const tableNode = page.root.children?.[1]
    expect((tableNode?.props?.columns as readonly unknown[])?.length).toBe(5)
    const css = emitProjectNodeStylesCss(wrapAsProject([page]))
    expect(css).toContain('[data-state="loading"]')
  })

  it('builds Reference Page 2: model-driven edit form with validation & save', () => {
    let page: IExpressivePage = {
      id: 'product-edit',
      root: { id: 'edit-root', part: 'shadcn:stack', props: { direction: 'column', gap: '4' } }
    }
    page = applyPageSettingsPatch(page, {
      route: '/products/:id/edit',
      title: 'Edit Product',
      guard: 'auth',
      onMount: 'load-product'
    })
    const formNode = generateModelFormNode('product', PRODUCT_FIELDS, 'save-product')
    page = insertNodeIntoParent(page, 'edit-root', formNode)
    page = applyNodeStatePatch(page, 'product-form-submit', 'disabled', {
      style: { opacity: '0.45' }
    })

    expect(page.route).toBe('/products/:id/edit')
    const insertedForm = page.root.children?.[0]
    expect(insertedForm?.id).toBe('product-form-root')
    // 5 typed fields + 1 submit button
    expect(insertedForm?.children?.length).toBe(6)
    expect(insertedForm?.children?.[3]?.part).toBe('shadcn:select')
    expect(insertedForm?.children?.[4]?.part).toBe('shadcn:switch')
    const css = emitProjectNodeStylesCss(wrapAsProject([page]))
    expect(css).toContain(':disabled')
  })

  it('builds Reference Page 3: responsive dashboard with charts at 3 widths + states + UI panels', () => {
    let page: IExpressivePage = {
      id: 'dashboard',
      root: { id: 'dash-root', part: 'shadcn:stack', props: { direction: 'column', gap: '6' } }
    }
    page = applyPageSettingsPatch(page, { route: '/dashboard', title: 'Analytics Dashboard' })
    page = insertNodeIntoParent(page, 'dash-root', {
      id: 'kpi-grid',
      part: 'shadcn:stack',
      children: [
        { id: 'rev-chart', part: 'chart:line', props: { title: 'Revenue' } },
        { id: 'ord-chart', part: 'chart:bar', props: { title: 'Orders' } }
      ]
    })
    page = applyResponsivePatch(page, 'kpi-grid', 'desktop', {
      layout: { display: 'grid', columns: '1fr 1fr', gap: '16px' }
    })
    page = applyResponsivePatch(page, 'kpi-grid', 'tablet', {
      layout: { display: 'grid', columns: '1fr 1fr', gap: '12px' }
    })
    page = applyResponsivePatch(page, 'kpi-grid', 'mobile', {
      layout: { display: 'flex', direction: 'column', gap: '8px' }
    })
    page = applyNodeStatePatch(page, 'rev-chart', 'hover', {
      style: { outline: '1px solid var(--accent)' }
    })

    const css = emitProjectNodeStylesCss(wrapAsProject([page]))
    expect(css).toContain('@media')
    expect(css).toContain('grid-template-columns: 1fr 1fr')
    expect(css).toContain('flex-direction: column')
    expect(css).toContain(':hover')

    expect(EVENT_CHAIN_STEP_PALETTE.length).toBe(16)
    expect(buildVscodeFileUrl('/repo/app', 'metadata/pages/dashboard.json')).toBe(
      'vscode://file//repo/app/metadata/pages/dashboard.json'
    )

    const inspectorHtml = renderToStaticMarkup(
      createElement(
        TooltipProvider,
        null,
        createElement(StudioExpressiveInspector, {
          nodeId: 'kpi-grid',
          deviceWidth: 'desktop',
          folderPath: '/repo/app',
          unitPath: 'metadata/pages/dashboard.json',
          modelIds: ['product']
        })
      )
    )
    expect(inspectorHtml).toContain('studio-expressive-inspector')
    expect(inspectorHtml).toContain('vscode://file//repo/app/metadata/pages/dashboard.json')

    const settingsHtml = renderToStaticMarkup(
      createElement(
        TooltipProvider,
        null,
        createElement(StudioPageSettingsPanel, {
          page: { id: 'dashboard', route: '/dashboard', root: { id: 'r', part: 'shadcn:stack' } }
        })
      )
    )
    expect(settingsHtml).toContain('data-testid="page-settings"')
  })
})
