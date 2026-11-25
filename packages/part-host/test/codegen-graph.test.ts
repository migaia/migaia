import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { asyncDisposeKey } from '@migaia/plugin-host'
import { describe, expect, it } from 'vitest'
import { PartHostErrorCode } from '../src/error-code.ts'
import {
  createPartHost,
  definePartLibraryPlugin,
  queryImpact,
  queryNode,
  queryOverview,
  queryPart,
  queryStore,
  queryTrace
} from '../src/sdk/index.ts'

describe('@migaia/part-host/sdk unified PartHost via @migaia/plugin-host features & pipelines', () => {
  it('assembles multi-library namespaced plugins on PartHost and runs Agent point-line-surface queries + check pipeline', async () => {
    /** Temporary project root. */
    const root = mkdtempSync(join(tmpdir(), 'part-host-sdk-'))
    /** Unified PartHost backed by `@migaia/plugin-host`. */
    const host = await createPartHost({
      plugins: [
        definePartLibraryPlugin({
          name: 'layout',
          definitions: [
            {
              id: 'layout:shell',
              kind: 'part',
              moduleSpecifier: '@migaia/part-layouts',
              config: {
                kind: 'part',
                library: 'layout',
                component: 'LayoutShell',
                container: true,
                props: {},
                events: []
              }
            }
          ]
        }),
        definePartLibraryPlugin({
          name: 'shadcn',
          definitions: [
            {
              id: 'shadcn:button',
              kind: 'part',
              moduleSpecifier: '@migaia/part-plugin-shadcn',
              config: {
                kind: 'part',
                library: 'shadcn',
                component: 'Button',
                props: { label: 'string' },
                events: ['press']
              }
            }
          ]
        }),
        definePartLibraryPlugin({
          name: 'chart',
          definitions: [
            {
              id: 'chart:echarts',
              kind: 'part',
              moduleSpecifier: '@migaia/part-plugin-chart/echarts',
              config: {
                kind: 'part',
                library: 'chart',
                component: 'EChartsPart',
                props: { option: 'object' },
                events: []
              }
            },
            {
              id: 'chart:lightweight',
              kind: 'part',
              moduleSpecifier: '@migaia/part-plugin-chart/lightweight',
              config: {
                kind: 'part',
                library: 'chart',
                component: 'FinancialChartPart',
                props: { series: 'object' },
                events: []
              }
            }
          ],
          onCheck(payload) {
            if (payload.project.pages.length === 0) {
              payload.findings.push({
                level: 'warning',
                path: payload.project.root,
                message: 'no pages'
              })
            }
          }
        }),
        definePartLibraryPlugin({
          name: 'graphics',
          definitions: [
            {
              id: 'graphics:shader',
              kind: 'part',
              moduleSpecifier: '@migaia/part-plugin-graphics',
              config: {
                kind: 'part',
                library: 'graphics',
                component: 'ShaderView',
                props: { fragment: 'string' },
                events: []
              }
            }
          ]
        }),
        definePartLibraryPlugin({
          name: 'external-ui-ecosystems',
          definitions: [
            {
              id: 'antd:table',
              kind: 'part',
              moduleSpecifier: '@migaia/part-plugin-antd/table',
              config: {
                kind: 'part',
                library: 'antd',
                component: 'AntdTable',
                props: {},
                events: []
              }
            },
            {
              id: 'formily:form',
              kind: 'part',
              moduleSpecifier: '@migaia/part-plugin-formily/form',
              config: {
                kind: 'part',
                library: 'formily',
                component: 'FormilyForm',
                container: true,
                props: {},
                events: []
              }
            },
            {
              id: 'antv:g6-graph',
              kind: 'part',
              moduleSpecifier: '@migaia/part-plugin-antv/g6',
              config: {
                kind: 'part',
                library: 'antv',
                component: 'AntvG6Graph',
                props: {},
                events: []
              }
            },
            {
              id: 'element:button',
              kind: 'part',
              moduleSpecifier: '@migaia/part-plugin-element/button',
              config: {
                kind: 'part',
                library: 'element',
                component: 'ElementButton',
                props: {},
                events: []
              }
            }
          ]
        })
      ]
    })

    try {
      mkdirSync(join(root, 'stores'), { recursive: true })
      mkdirSync(join(root, 'derives'), { recursive: true })
      mkdirSync(join(root, 'effects'), { recursive: true })
      mkdirSync(join(root, 'messages'), { recursive: true })
      mkdirSync(join(root, 'pages'), { recursive: true })

      writeFileSync(
        join(root, 'part.project.json'),
        JSON.stringify({ org: 'acme', project: 'trading-desk' })
      )
      writeFileSync(
        join(root, 'stores/market.ts'),
        `export const initial = { symbol: 'BTC-USD', interval: '1h' }\nexport default defineCodegenStore({ initial: 'initial', scope: 'app' })\n`
      )
      writeFileSync(
        join(root, 'derives/kline-option.ts'),
        `export function buildOption(s: any) { return { title: s.market.symbol } }\nexport default defineCodegenDerive({ reads: ['market'], compute: 'buildOption' })\n`
      )
      writeFileSync(
        join(root, 'effects/switch-symbol.ts'),
        `export function switchSymbol(ctx: any) { ctx.stores.market.setField('symbol', ctx.detail) }\nexport default defineCodegenEffect({ run: 'switchSymbol', writes: ['market'] })\n`
      )
      writeFileSync(
        join(root, 'messages/desk.ts'),
        `export const deskMessages = { en: { title: 'Trading Desk' }, zh: { title: '交易台' } }\nexport default defineCodegenMessages({ defaultLocale: 'en', catalogs: 'deskMessages' })\n`
      )
      writeFileSync(
        join(root, 'pages/desk.json'),
        JSON.stringify({
          id: 'desk',
          root: {
            id: 'root',
            part: 'layout:shell',
            children: [
              {
                id: 'symbol-btn',
                part: 'shadcn:button',
                props: { label: { $t: 'desk:title' } },
                on: { press: 'switch-symbol' }
              },
              {
                id: 'candle-chart',
                part: 'chart:lightweight',
                bind: { series: { derive: 'kline-option' } }
              },
              {
                id: 'bar-chart',
                part: 'chart:echarts',
                bind: { option: { derive: 'kline-option' } }
              },
              {
                id: 'gpu-bg',
                part: 'graphics:shader',
                props: { fragment: 'void main(){}' }
              },
              {
                id: 'order-form',
                part: 'formily:form',
                children: [{ id: 'antd-tbl', part: 'antd:table' }]
              },
              { id: 'topo-graph', part: 'antv:g6-graph' },
              { id: 'el-btn', part: 'element:button' }
            ]
          }
        })
      )

      /** Scanned project via `scan` pipeline. */
      const project = host.scan(root)
      /** Capability graph via `graph` pipeline. */
      const graph = host.graph(project)
      expect(graph.problems).toEqual([])
      expect(host.check(project, graph)).toEqual([])

      /** Agent panoramic overview query via `host.query`. */
      const overview = host.query(graph, { kind: 'overview' }) as ReturnType<typeof queryOverview>
      expect(overview.surfaces.pages).toEqual(['desk'])
      expect(overview.summary.problems).toBe(0)

      /** Agent point localization on `chart:lightweight`. */
      const lwPart = queryPart(graph, 'chart:lightweight')
      expect(lwPart?.part.library).toBe('chart')
      expect(lwPart?.part.path).toBe('@migaia/part-plugin-chart/lightweight')
      expect(lwPart?.instances.map((i) => i.key)).toEqual(['node:desk/candle-chart'])

      /** Agent point localization on `symbol-btn` (i18n + event + part library). */
      const btnNode = queryNode(graph, 'desk', 'symbol-btn')
      expect(btnNode?.part?.library).toBe('shadcn')
      expect(btnNode?.i18n[0]?.messages.key).toBe('messages:desk')

      /** Agent end-to-end causal trace from `symbol-btn.press` to BOTH chart nodes. */
      const trace = queryTrace(graph, 'desk', 'symbol-btn', 'press')
      expect(trace?.mutatedStores.map((s) => s.key)).toEqual(['store:market'])
      expect(trace?.affectedDerives.map((d) => d.key)).toEqual(['derive:kline-option'])
      expect(trace?.affectedNodes.map((n) => n.node.key).sort()).toEqual([
        'node:desk/bar-chart',
        'node:desk/candle-chart'
      ])

      /** Agent blast-radius impact query for `store:market`. */
      const impact = queryImpact(graph, 'store:market')
      expect(impact?.directCount).toBe(2)
      expect(impact?.transitiveCount).toBe(3)
      expect(impact?.transitive.map((t) => t.unit.key).sort()).toEqual([
        'node:desk/bar-chart',
        'node:desk/candle-chart',
        'node:desk/symbol-btn'
      ])

      /** Store readers/writers query. */
      const storeQ = queryStore(graph, 'market')
      expect(storeQ.writers).toHaveLength(1)
      expect(storeQ.readers.length).toBeGreaterThanOrEqual(3)
    } finally {
      await host.dispose()
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('rejects hidden store imports inside effects to enforce Agent authoring standards', async () => {
    /** Temporary project root. */
    const root = mkdtempSync(join(tmpdir(), 'part-host-check-'))
    /** Empty PartHost. */
    const host = await createPartHost()
    try {
      mkdirSync(join(root, 'stores'), { recursive: true })
      mkdirSync(join(root, 'effects'), { recursive: true })
      writeFileSync(
        join(root, 'part.project.json'),
        JSON.stringify({ org: 'acme', project: 'bad' })
      )
      writeFileSync(
        join(root, 'stores/x.ts'),
        `export const initial = { v: 1 }\nexport default defineCodegenStore({ initial: 'initial' })\n`
      )
      writeFileSync(
        join(root, 'effects/bad.ts'),
        `import { initial } from '../stores/x.ts'\nexport function run(ctx: any) { void initial; ctx.stores.x.set({ v: 2 }) }\nexport default defineCodegenEffect({ run: 'run' })\n`
      )
      /** Scanned project & findings. */
      const project = host.scan(root)
      const findings = host.check(project)
      expect(findings.some((f) => f.message.includes('imports "../stores/x.ts" directly'))).toBe(
        true
      )
      expect(
        findings.some((f) => f.message.includes('writes store "x" but does not declare it'))
      ).toBe(true)
    } finally {
      await host.dispose()
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('enforces WeakMap SDK admission and coded HOST_DISPOSED lifecycle errors like rpc-host', async () => {
    /** Plain forged plugin object lacking SDK WeakMap identity. */
    const forged = { name: 'forged', install: () => ({}) }
    await expect(createPartHost({ plugins: [forged as never] })).rejects.toMatchObject({
      source: 'part.host',
      code: PartHostErrorCode.pluginOptionsInvalid
    })

    /** Live PartHost disposed via asyncDisposeKey. */
    const host = await createPartHost()
    await host[asyncDisposeKey]()
    expect(() => host.definitions()).toThrowError(/disposed/i)
  })
})
