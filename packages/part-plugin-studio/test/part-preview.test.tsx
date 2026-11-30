/**
 * Verifies `StudioPartPreview` real component rendering, ErrorBoundary isolation, plain-language
 * fallback, `HIDDEN_INSPECTOR_PROPS` filtering (`testId`), and `zh` human part/prop labels.
 */
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import {
  buildPropRows,
  humanPartName,
  humanPropLabel,
  StudioPartPreview
} from '../src/runtime-entry.ts'

describe('StudioPartPreview and human Inspector labels', () => {
  it('renders real shadcn:button component with example props and plain fallback when unregistered', () => {
    const btnHtml = renderToStaticMarkup(
      createElement(StudioPartPreview, {
        partId: 'shadcn:button',
        example: { label: 'Save Order', variant: 'default' },
        locale: 'zh'
      })
    )
    expect(btnHtml).toContain('data-testid="part-preview-frame"')
    expect(btnHtml).toContain('<button')
    expect(btnHtml).toContain('Save Order')
    expect(btnHtml).not.toContain('slot: children')

    const drawerHtml = renderToStaticMarkup(
      createElement(StudioPartPreview, {
        partId: 'shadcn:drawer',
        example: { title: 'Order Filters', description: 'Filter by status' },
        locale: 'zh'
      })
    )
    expect(drawerHtml).toContain('data-testid="part-preview-frame"')
    expect(drawerHtml).toContain('Order Filters')
    expect(drawerHtml).not.toContain('暂无预览')

    const splitHtml = renderToStaticMarkup(
      createElement(StudioPartPreview, {
        partId: 'layout:splitter',
        locale: 'zh'
      })
    )
    expect(splitHtml).toContain('data-testid="part-preview-frame"')

    const emptyHtml = renderToStaticMarkup(
      createElement(StudioPartPreview, {
        partId: 'custom:unknown-widget',
        locale: 'zh'
      })
    )
    expect(emptyHtml).toContain('data-testid="part-preview-empty"')
    expect(emptyHtml).toContain('暂无预览')
  })

  it('hides testId and contentClassName from Inspector prop rows and humanizes part and prop labels in zh', () => {
    const rows = buildPropRows(
      { id: 'n1', part: 'shadcn:button', props: { label: 'OK', testId: 'btn-ok' } },
      {
        props: {
          label: 'string',
          testId: 'string',
          contentClassName: 'string',
          size: 'string',
          columns: 'array'
        }
      },
      []
    )
    expect(rows.map((r) => r.name)).toEqual(['label', 'size'])
    expect(humanPartName('shadcn:tabs', 'Tabs', 'zh')).toBe('标签页')
    expect(humanPartName('dom-button', undefined, 'zh')).toBe('交互按钮')
    expect(humanPartName('stats-card', undefined, 'zh')).toBe('统计卡片')
    expect(humanPartName('layout:splitter', undefined, 'zh')).toBe('分栏容器')
    expect(humanPartName('graphics:dot-grid', undefined, 'zh')).toBe('点阵网格')
    expect(humanPropLabel('title', 'zh')).toBe('标题')
    expect(humanPropLabel('disabled', 'zh')).toBe('禁用')
  })
})
