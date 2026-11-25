import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createPartHost, queryPart, queryTrace } from '@migaia/part-host'
import { layoutsPlugin } from '@migaia/part-layouts'
import { chartPlugins } from '@migaia/part-plugin-chart'
import { devtoolsPlugin } from '@migaia/part-plugin-devtools'
import { domPlugin } from '@migaia/part-plugin-dom'
import { graphicsPlugin } from '@migaia/part-plugin-graphics'
import { reactPlugin } from '@migaia/part-plugin-react'
import { routerPlugin } from '@migaia/part-plugin-router'

describe('end-to-end PartHost assembling configurable DOM, React, Chart, Graphics, Layouts, Router, and Devtools plugins from root entries', () => {
  it('assembles ECharts + Lightweight Financial + Vega + Recharts + Graphics + Layouts + DOM + React on PartHost and enforces check/emit pipelines', async () => {
    /** Temporary project root. */
    const root = mkdtempSync(join(tmpdir(), 'partom-part-host-e2e-'))
    /** Unified `@migaia/part-host` PartHost with configurable plugin factories. */
    const host = await createPartHost({
      plugins: [
        domPlugin({ strictObserverThreshold: true }),
        reactPlugin(),
        layoutsPlugin(),
        ...chartPlugins({ echarts: true, lightweight: true, vega: true, recharts: true }),
        graphicsPlugin(),
        routerPlugin({ emitManifest: true }),
        devtoolsPlugin({ enabled: true })
      ]
    })
    try {
      mkdirSync(join(root, 'stores'), { recursive: true })
      mkdirSync(join(root, 'effects'), { recursive: true })
      mkdirSync(join(root, 'pages'), { recursive: true })
      writeFileSync(
        join(root, 'part.project.json'),
        JSON.stringify({ org: 'acme', project: 'quant' })
      )
      writeFileSync(
        join(root, 'stores/feed.ts'),
        `export const initial = { candles: [], option: {} }\nexport default defineStore({ initial: 'initial' })\n`
      )
      writeFileSync(
        join(root, 'effects/sync.ts'),
        `export function syncFeed(ctx: any) { ctx.stores.feed.setField('candles', ctx.detail) }\nexport default defineEffect({ run: 'syncFeed', writes: ['feed'] })\n`
      )
      writeFileSync(
        join(root, 'pages/quant.json'),
        JSON.stringify({
          id: 'quant',
          root: {
            id: 'shell',
            part: 'layout:shell',
            children: [
              {
                id: 'kline',
                part: 'chart:lightweight',
                bind: { data: { store: 'feed', select: 'candles' } },
                on: {
                  visibleRangeChange: 'sync',
                  visible: {
                    source: 'visible',
                    options: { threshold: 2 },
                    steps: [{ effect: 'sync' }]
                  }
                }
              },
              {
                id: 'bar',
                part: 'chart:echarts',
                bind: { option: { store: 'feed', select: 'option' } }
              },
              {
                id: 'shader',
                part: 'graphics:shader',
                props: { fragment: 'void main(){}' }
              },
              {
                id: 'bad-vega',
                part: 'chart:vega',
                props: { spec: { invalidKey: true } }
              },
              {
                id: 'orphan-rc-line',
                part: 'chart:rc-line',
                props: { dataKey: 'price' }
              }
            ]
          }
        })
      )

      /** Scanned project & capability graph. */
      const project = host.scan(root)
      const graph = host.graph(project)
      expect(graph.problems).toEqual([])

      /** Plugin check pipeline findings across Vega, Recharts, and DOM observer thresholds. */
      const findings = host.check(project, graph)
      expect(findings.some((f) => f.message.includes('chart:vega spec must declare'))).toBe(true)
      expect(
        findings.some((f) =>
          f.message.includes('must be placed inside a "chart:recharts" container')
        )
      ).toBe(true)
      expect(
        findings.some((f) => f.message.includes('observer threshold must be between 0 and 1'))
      ).toBe(true)

      expect(queryPart(graph, 'chart:lightweight')?.part.path).toBe(
        '@migaia/part-plugin-chart/lightweight'
      )
      expect(queryPart(graph, 'chart:echarts')?.part.path).toBe('@migaia/part-plugin-chart/echarts')
      expect(queryPart(graph, 'graphics:shader')?.part.path).toBe('@migaia/part-plugin-graphics')
      /** Causal trace from K-line event through store to both charts. */
      const trace = queryTrace(graph, 'quant', 'kline', 'visibleRangeChange')
      expect(trace?.mutatedStores.map((s) => s.key)).toEqual(['store:feed'])
      expect(trace?.affectedNodes.map((n) => n.node.key).sort()).toEqual([
        'node:quant/bar',
        'node:quant/kline'
      ])

      /** Emitted files in prod vs dev modes. */
      const outDir = join(root, '.generated')
      const prodFiles = host.codegen.emit(project, graph, { outDir, dev: false, target: 'react' })
      const pageTsx = prodFiles.get(join(outDir, 'pages/quant.tsx')) ?? ''
      expect(pageTsx).toContain("from '@migaia/part-plugin-chart/lightweight'")
      expect(pageTsx).toContain("from '@migaia/part-plugin-chart/echarts'")
      expect(pageTsx).toContain("from '@migaia/part-plugin-graphics'")
      expect(pageTsx).toContain("from '@migaia/part-layouts'")
      expect(prodFiles.has(`${outDir}/routes.manifest.json`)).toBe(true)
      expect(prodFiles.has(`${outDir}/devmap.json`)).toBe(false)

      const devFiles = host.codegen.emit(project, graph, { outDir, dev: true, target: 'react' })
      expect(devFiles.has(`${outDir}/devmap.json`)).toBe(true)
      expect(devFiles.get(`${outDir}/devmap.json`)).toContain('"chart:lightweight"')
    } finally {
      await host.dispose()
      rmSync(root, { recursive: true, force: true })
    }
  })
})
