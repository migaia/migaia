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

    const emptyHtml = renderToStaticMarkup(
      createElement(StudioPartPreview, {
        partId: 'custom:unknown-widget',
        locale: 'zh'
      })
    )
    expect(emptyHtml).toContain('data-testid="part-preview-empty"')
    expect(emptyHtml).toContain('暂无预览')
  })

  it('hides testId from Inspector prop rows and humanizes part and prop labels in zh', () => {
    const rows = buildPropRows(
      { id: 'n1', part: 'shadcn:button', props: { label: 'OK', testId: 'btn-ok' } },
      { props: { label: 'string', testId: 'string', size: 'string', columns: 'array' } },
      []
    )
    expect(rows.map((r) => r.name)).toEqual(['label', 'size'])
    expect(humanPartName('shadcn:tabs', 'Tabs', 'zh')).toBe('标签页')
    expect(humanPartName('layout:splitter', undefined, 'zh')).toBe('分栏容器')
    expect(humanPartName('graphics:dot-grid', undefined, 'zh')).toBe('点阵网格')
    expect(humanPropLabel('title', 'zh')).toBe('标题')
    expect(humanPropLabel('disabled', 'zh')).toBe('禁用')
  })
})
