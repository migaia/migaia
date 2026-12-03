/**
 * Verifies all 30 fine-grained `shadcn:tianshu-*` parts are registered with valid `definePart`
 * metadata under `src/parts/` and that every `src/tianshu/*.tsx` module stays within the 150-line
 * granularity ceiling.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { TianshuDataTable } from '../src/tianshu/data-table.tsx'
import { TianshuGraphInspector } from '../src/tianshu/graph-inspector.tsx'
import { TianshuMaterialDetail } from '../src/tianshu/material-detail.tsx'

/** Package root of `@migaia/part-plugin-shadcn`. */
const PKG_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)))

/** Expected 30 fine-grained Tianshu part directory names under `src/parts/`. */
const EXPECTED_TIANSHU_PARTS = [
  'tianshu-app-shell',
  'tianshu-rail-tree',
  'tianshu-header-bar',
  'tianshu-page-head',
  'tianshu-stat-strip',
  'tianshu-project-card',
  'tianshu-activity-timeline',
  'tianshu-delivery-pipeline',
  'tianshu-map-panel',
  'tianshu-auth-split',
  'tianshu-list-page',
  'tianshu-data-table',
  'tianshu-empty-state',
  'tianshu-table-skeleton',
  'tianshu-settings-section',
  'tianshu-form-footer',
  'tianshu-danger-zone',
  'tianshu-dialog',
  'tianshu-form-field',
  'tianshu-alert',
  'tianshu-preset-cards',
  'tianshu-toast-stack',
  'tianshu-tenant-menu',
  'tianshu-avatar-menu',
  'tianshu-editor-bar',
  'tianshu-editor-layout',
  'tianshu-inspector-section',
  'tianshu-event-chain',
  'tianshu-project-tabs',
  'tianshu-segmented-control'
] as const

/** Counts non-blank, non-comment code lines in a TypeScript/TSX file. */
function countCodeLines(source: string): number {
  let count = 0
  for (const raw of source.split('\n')) {
    const line = raw.trim()
    if (line === '' || line.startsWith('//') || line.startsWith('/*') || line.startsWith('*')) {
      continue
    }
    count += 1
  }
  return count
}

describe('@migaia/part-plugin-shadcn fine-grained Tianshu parts', () => {
  it('registers all 30 tianshu-* definePart wrappers under src/parts/', () => {
    for (const partDir of EXPECTED_TIANSHU_PARTS) {
      const entry = join(PKG_ROOT, 'src', 'parts', partDir, 'index.tsx')
      expect(existsSync(entry)).toBe(true)
      const src = readFileSync(entry, 'utf8')
      expect(src).toContain('export default definePart(')
      expect(countCodeLines(src)).toBeLessThanOrEqual(60)
    }
  })

  it('keeps every src/tianshu/*.tsx component module within the 150-line granularity ceiling', () => {
    const tianshuDir = join(PKG_ROOT, 'src', 'tianshu')
    for (const name of readdirSync(tianshuDir)) {
      if (!name.endsWith('.tsx')) continue
      const src = readFileSync(join(tianshuDir, name), 'utf8')
      expect(countCodeLines(src), `${name} exceeded 150 code lines`).toBeLessThanOrEqual(150)
    }
  })

  it('renders code-styled ids when monoField/titleMono/rel.mono are true and normal text otherwise', () => {
    const tableHtml = renderToStaticMarkup(
      createElement(
        TianshuDataTable<{
          readonly id: string
          readonly name: string
          readonly nameMono: boolean
        }>,
        {
          columns: [
            { id: 'name', header: 'Name', field: 'name', bold: true, monoField: 'nameMono' }
          ],
          rows: [
            { id: '1', name: '订单筛选', nameMono: false },
            { id: '2', name: 'orders-state', nameMono: true }
          ]
        }
      )
    )
    expect(tableHtml).toContain('<b>订单筛选</b>')
    expect(tableHtml).toContain('<code class="ts-mono font-mono">orders-state</code>')

    const inspHtml = renderToStaticMarkup(
      createElement(TianshuGraphInspector, {
        kindLabel: '状态仓库',
        title: 'orders-state',
        titleMono: true,
        address: 'store:orders-state',
        incoming: [
          { id: 'derive:a', label: '可见订单', edgeKind: '读取', mono: false },
          { id: 'derive:b', label: 'raw-derive', edgeKind: '读取', mono: true }
        ]
      })
    )
    expect(inspHtml).toContain('<code class="ts-mono font-mono font-semibold">orders-state</code>')
    expect(inspHtml).toContain('<span class="truncate">可见订单</span>')
    expect(inspHtml).toContain('<code class="ts-mono font-mono truncate">raw-derive</code>')

    const detailHtml = renderToStaticMarkup(
      createElement(TianshuMaterialDetail, {
        kindLabel: '状态仓库',
        title: 'orders-state',
        titleMono: true,
        address: 'store:orders-state',
        relations: [{ id: 'derive:b', label: 'raw-derive', edgeKind: '读取', mono: true }]
      })
    )
    expect(detailHtml).toContain(
      '<code class="ts-mono font-mono font-semibold">orders-state</code>'
    )
    expect(detailHtml).toContain('<code class="ts-mono font-mono">raw-derive</code>')
  })
})
