/**
 * Verifies `StudioPartPreview` real component / preview-runtime iframe rendering, plain-language
 * fallback, `HIDDEN_INSPECTOR_PROPS` filtering (`testId`, `className`, `contentClassName`), and
 * `zh` human part/prop labels.
 */
import { TooltipProvider } from '@migaia/part-plugin-shadcn/ui/tooltip'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { StudioDeriveRow } from '../src/parts/derive-row/index.tsx'
import { StudioEditorBar } from '../src/parts/editor-bar/index.tsx'
import { StudioEventChainRow } from '../src/parts/event-chain-row/index.tsx'
import { StudioPageSettingsPanel } from '../src/parts/page-settings-panel/index.tsx'
import { StudioPaletteItem } from '../src/parts/palette-item/index.tsx'
import { StudioSourceRow } from '../src/parts/source-row/index.tsx'
import { StudioStoreCard } from '../src/parts/store-card/index.tsx'
import { StudioUnitConfigPanel } from '../src/parts/unit-config-panel/index.tsx'
import { StudioUnitCreator } from '../src/parts/unit-creator/index.tsx'
import {
  buildContractRows,
  buildPropRows,
  humanPartName,
  humanPropLabel,
  localizeGraphKind,
  StudioPartPreview
} from '../src/runtime-entry.ts'

describe('StudioPartPreview and human Inspector labels', () => {
  it('renders an explicit component or project preview-runtime iframe, and plain fallback when absent', () => {
    const compHtml = renderToStaticMarkup(
      createElement(StudioPartPreview, {
        partId: 'shadcn:button',
        component: (p: Record<string, unknown>) =>
          createElement('button', null, String(p.label ?? '')),
        example: { label: 'Save Order' },
        locale: 'zh'
      })
    )
    expect(compHtml).toContain('data-testid="part-preview-frame"')
    expect(compHtml).toContain('<button>Save Order</button>')

    const iframeHtml = renderToStaticMarkup(
      createElement(StudioPartPreview, {
        partId: 'shadcn:drawer',
        previewUrl: '/__preview/?part-preview=shadcn%3Adrawer',
        locale: 'zh'
      })
    )
    expect(iframeHtml).toContain('data-testid="part-preview-frame"')
    expect(iframeHtml).toContain('data-testid="part-preview-iframe"')
    expect(iframeHtml).toContain('/__preview/?part-preview=shadcn%3Adrawer')

    const emptyHtml = renderToStaticMarkup(
      createElement(StudioPartPreview, {
        partId: 'custom:unknown-widget',
        locale: 'zh'
      })
    )
    expect(emptyHtml).toContain('data-testid="part-preview-empty"')
    expect(emptyHtml).toContain('暂无预览')
  })

  it('hides testId, className, and contentClassName from Inspector prop rows and humanizes labels in zh', () => {
    const rows = buildPropRows(
      { id: 'n1', part: 'shadcn:button', props: { label: 'OK', testId: 'btn-ok' } },
      {
        props: {
          label: 'string',
          testId: 'string',
          className: 'string',
          contentClassName: 'string',
          size: 'string',
          columns: 'array'
        }
      },
      []
    )
    expect(rows.map((r) => r.name)).toEqual(['label', 'size'])
    expect(humanPartName('shadcn:tabs', 'Tabs', 'zh')).toBe('Tabs')
    expect(
      humanPartName('layout:splitter', undefined, 'zh', {
        editor: { title: { zh: '分割面板', en: 'Splitter' } }
      })
    ).toBe('分割面板')
    expect(humanPartName('layout:splitter', undefined, 'zh')).toBe('layout:splitter')
    expect(humanPartName('graphics:dot-grid', undefined, 'zh')).toBe('graphics:dot-grid')
    expect(humanPropLabel('title', 'zh')).toBe('标题')
    expect(humanPropLabel('disabled', 'zh')).toBe('禁用')
  })

  it('renders localized material titles in normal text and untitled raw ids in code style', () => {
    const titledStore = renderToStaticMarkup(
      createElement(StudioStoreCard, {
        item: {
          id: 'filters',
          title: '订单筛选',
          path: 'stores/filters.ts',
          testid: 'store-filters',
          scope: 'app',
          persist: undefined,
          fields: ['status'],
          config: {}
        },
        locale: 'zh'
      })
    )
    expect(titledStore).toContain('订单筛选')
    expect(titledStore).not.toContain('<code')

    const untitledStore = renderToStaticMarkup(
      createElement(StudioStoreCard, {
        item: {
          id: 'orders-state',
          path: 'stores/orders-state.ts',
          testid: 'store-orders-state',
          scope: 'app',
          persist: undefined,
          fields: ['rows'],
          config: {}
        },
        locale: 'zh'
      })
    )
    expect(untitledStore).toContain(
      '<code class="truncate font-mono font-semibold">orders-state</code>'
    )

    const titledDerive = renderToStaticMarkup(
      createElement(StudioDeriveRow, {
        item: {
          id: 'visible-orders',
          title: '可见订单',
          path: 'derives/visible-orders.ts',
          reads: ['orders']
        },
        locale: 'zh'
      })
    )
    expect(titledDerive).toContain('可见订单')
    expect(titledDerive).not.toContain('<code')

    const untitledDerive = renderToStaticMarkup(
      createElement(StudioDeriveRow, {
        item: { id: 'raw-derive', path: 'derives/raw-derive.ts', reads: [] },
        locale: 'zh'
      })
    )
    expect(untitledDerive).toContain(
      '<code class="font-mono text-[11px] font-medium">raw-derive</code>'
    )

    const untitledSource = renderToStaticMarkup(
      createElement(StudioSourceRow, {
        item: {
          id: 'orders.list',
          resource: 'orders',
          op: 'list',
          path: 'resources/orders.ts',
          testid: 'source-orders.list'
        },
        locale: 'zh'
      })
    )
    expect(untitledSource).toContain(
      '<code class="truncate font-mono text-[11px]">orders.list</code>'
    )

    const untitledPalette = renderToStaticMarkup(
      createElement(
        TooltipProvider,
        null,
        createElement(StudioPaletteItem, {
          id: 'custom:raw-widget',
          isCell: true,
          hasTitle: false,
          locale: 'zh'
        })
      )
    )
    expect(untitledPalette).toContain(
      '<code class="truncate font-mono font-medium">custom:raw-widget</code>'
    )
  })

  it('localizes graph kinds, contract rows, page settings, event rows, unit selectors, and add-page trigger in zh', () => {
    expect(localizeGraphKind('store', 'zh')).toBe('状态仓库')
    expect(localizeGraphKind('resource-op', 'zh')).toBe('数据操作')
    const contractRows = buildContractRows(
      { kind: 'store', id: 'filters', path: 'stores/filters.ts' },
      {
        graph: { nodes: [], edges: [] },
        pages: [],
        units: [
          {
            kind: 'store',
            id: 'filters',
            path: 'stores/filters.ts',
            origin: 'project',
            config: {}
          }
        ],
        storeShapes: {}
      },
      'zh'
    )
    expect(contractRows.find((r) => r.id === 'path')).toEqual({
      id: 'path',
      label: '路径',
      value: 'stores/filters.ts'
    })
    expect(contractRows.find((r) => r.id === 'kind')).toEqual({
      id: 'kind',
      label: '类型',
      value: '状态仓库'
    })

    const pageSettingsHtml = renderToStaticMarkup(
      createElement(
        TooltipProvider,
        null,
        createElement(StudioPageSettingsPanel, {
          locale: 'zh',
          page: { id: 'orders', route: '/orders', root: { id: 'r', part: 'shadcn:stack' } }
        })
      )
    )
    expect(pageSettingsHtml).not.toContain('auth / role')
    expect(pageSettingsHtml).not.toContain('layout id')
    expect(pageSettingsHtml).not.toContain('onMount effect id')
    expect(pageSettingsHtml).toContain('进入守卫')

    const eventRowHtml = renderToStaticMarkup(
      createElement(StudioEventChainRow, {
        locale: 'zh',
        item: {
          event: 'press',
          chain: {
            modifiers: [{ use: 'debounce', ms: 300 }],
            steps: [{ effect: 'refresh-orders' }]
          },
          effects: [
            { kind: 'effect', id: 'refresh-orders', path: 'effects/refresh.ts', config: {} }
          ],
          stores: [],
          storeShapes: {}
        }
      })
    )
    expect(eventRowHtml).not.toContain('on:press')
    expect(eventRowHtml).not.toContain('args JSON')
    expect(eventRowHtml).toContain('触发 · 点击')
    expect(eventRowHtml).toContain('防抖')
    expect(eventRowHtml).toContain('data-testid="step-arg-args"')

    const unitCreatorHtml = renderToStaticMarkup(createElement(StudioUnitCreator, { locale: 'zh' }))
    expect(unitCreatorHtml).toContain('数据模型')

    const unitConfigHtml = renderToStaticMarkup(
      createElement(StudioUnitConfigPanel, { locale: 'zh', units: [] })
    )
    expect(unitConfigHtml).toContain('状态仓库')

    const roBarHtml = renderToStaticMarkup(
      createElement(
        TooltipProvider,
        null,
        createElement(StudioEditorBar, {
          locale: 'zh',
          readOnly: true,
          pageId: 'orders',
          pageOptions: [{ value: 'orders', label: '订单' }],
          onAddPage: () => undefined
        })
      )
    )
    expect(roBarHtml).toContain('data-testid="editor-add-page-btn"')
    expect(roBarHtml).toContain('disabled=""')
  })
})
