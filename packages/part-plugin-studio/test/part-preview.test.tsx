/**
 * Verifies `StudioPartPreview` real component / preview-runtime iframe rendering, plain-language
 * fallback, `HIDDEN_INSPECTOR_PROPS` filtering (`testId`, `className`, `contentClassName`), and
 * `zh` human part/prop labels.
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
    expect(humanPartName('shadcn:tabs', 'Tabs', 'zh')).toBe('标签页')
    expect(humanPartName('dom-button', undefined, 'zh')).toBe('交互按钮')
    expect(humanPartName('stats-card', undefined, 'zh')).toBe('统计卡片')
    expect(humanPartName('layout:splitter', undefined, 'zh')).toBe('分栏容器')
    expect(humanPartName('graphics:dot-grid', undefined, 'zh')).toBe('点阵网格')
    expect(humanPropLabel('title', 'zh')).toBe('标题')
    expect(humanPropLabel('disabled', 'zh')).toBe('禁用')
  })
})
