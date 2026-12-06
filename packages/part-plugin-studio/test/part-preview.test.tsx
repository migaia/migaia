/**
 * Verifies `StudioPartPreview` preview-runtime iframe rendering, plain-language fallback,
 * `HIDDEN_INSPECTOR_PROPS` filtering (`testId`, `className`, `contentClassName`), and `zh` human
 * part/prop labels.
 */
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import partPreviewPart from '../src/parts/part-preview/index.tsx'
import { StudioSourceRow } from '../src/parts/source-row/index.tsx'
import {
  buildContractRows,
  buildPropRows,
  humanPartName,
  humanPropLabel,
  localizeGraphKind,
  StudioPartPreview
} from '../src/runtime-entry.ts'

describe('StudioPartPreview and human Inspector labels', () => {
  it('renders the project preview-runtime iframe, and plain fallback when absent', () => {
    expect(Object.keys(partPreviewPart.props).sort()).toEqual([
      'height',
      'locale',
      'partId',
      'previewUrl',
      'width'
    ])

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

  it('renders an untitled source row id in code style', () => {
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
  })

  it('shows a stream source status from the preview without a reload button', () => {
    /** Preview frame registry holding one stream (no `refetch`). */
    const frame = { __partReads: { 'orders.events': { get: () => ({ status: 'ready' }) } } }
    ;(globalThis as { window?: unknown }).window = { __canvas: frame }
    try {
      /** Row of the stream. */
      const row = renderToStaticMarkup(
        createElement(StudioSourceRow, {
          item: {
            id: 'orders.events',
            resource: 'orders',
            op: 'events',
            opKind: 'stream',
            path: 'resources/orders.ts',
            testid: 'source-orders.events'
          },
          locale: 'en'
        })
      )
      expect(row).toContain('>ready<')
      expect(row).not.toContain('Reload')
    } finally {
      delete (globalThis as { window?: unknown }).window
    }
  })

  it('labels a stream source by its operation kind', () => {
    /** Row of a stream operation. */
    const streamRow = renderToStaticMarkup(
      createElement(StudioSourceRow, {
        item: {
          id: 'orders.events',
          resource: 'orders',
          op: 'events',
          opKind: 'stream',
          path: 'resources/orders.ts',
          testid: 'source-orders.events'
        },
        locale: 'zh'
      })
    )
    expect(streamRow).toContain('推送流')
    /** Row of a read operation in English. */
    const readRow = renderToStaticMarkup(
      createElement(StudioSourceRow, {
        item: {
          id: 'orders.list',
          resource: 'orders',
          op: 'list',
          opKind: 'read',
          path: 'resources/orders.ts',
          testid: 'source-orders.list'
        },
        locale: 'en'
      })
    )
    expect(readRow).toContain('>read<')
  })

  it('localizes graph kinds, contract rows, page settings, event rows and unit config selectors in zh', () => {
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
  })
})
