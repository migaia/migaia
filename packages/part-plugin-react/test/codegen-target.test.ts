import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createPartHost, definePartLibraryPlugin } from '@migaia/part-host/sdk'
import { reactCodegenPlugin } from '../src/codegen/index.ts'

describe('@migaia/part-plugin-react/codegen via PartHost', () => {
  it('emits tree-shaken imports per chart/UI library and covers i18n, HOC, hooks, WS/SSE, observer, and schedule', async () => {
    /** Temporary project root. */
    const root = mkdtempSync(join(tmpdir(), 'part-react-codegen-'))
    /** Unified PartHost assembling configurable reactCodegenPlugin({...}) + library plugins. */
    const host = await createPartHost({
      plugins: [
        reactCodegenPlugin({ devMarkers: false }),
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
              id: 'shadcn:text',
              kind: 'part',
              moduleSpecifier: '@migaia/part-plugin-shadcn',
              config: {
                kind: 'part',
                library: 'shadcn',
                component: 'Text',
                props: { text: 'string' },
                events: []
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
                props: { data: 'resource' },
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
                props: { feed: 'resource', frames: 'number' },
                events: []
              }
            },
            {
              id: 'chart:vega',
              kind: 'part',
              moduleSpecifier: '@migaia/part-plugin-chart/vega',
              config: {
                kind: 'part',
                library: 'chart',
                component: 'VegaPart',
                props: {},
                events: []
              }
            }
          ]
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
      mkdirSync(join(root, 'resources'), { recursive: true })
      mkdirSync(join(root, 'hooks'), { recursive: true })
      mkdirSync(join(root, 'hocs'), { recursive: true })
      mkdirSync(join(root, 'messages'), { recursive: true })
      mkdirSync(join(root, 'pages'), { recursive: true })

      writeFileSync(
        join(root, 'part.project.json'),
        JSON.stringify({ org: 'acme', project: 'finance' })
      )
      writeFileSync(
        join(root, 'stores/ui.ts'),
        `export const initial = { locale: 'en', symbol: 'AAPL' }\nexport const customEngine = { get: () => initial, set: () => {}, subscribe: () => () => {} }\nexport default defineCodegenStore({ initial: 'initial', engine: 'customEngine' })\n`
      )
      writeFileSync(
        join(root, 'resources/quotes.ts'),
        `export async function fetchQuotes() { return [] }\nexport default defineCodegenResource({ operations: { list: 'fetchQuotes' }, reads: ['list'], transport: 'xhr', streams: { live: { kind: 'ws', url: 'wss://quotes.example/ws' } } })\n`
      )
      writeFileSync(
        join(root, 'hooks/frame.ts'),
        `export function useFrameCount() { return { frames: 0 } }\nexport default defineCodegenHook({ use: 'useFrameCount', result: { frames: 'number' } })\n`
      )
      writeFileSync(
        join(root, 'hocs/with-card.tsx'),
        `export function withCard(C: any) { return C }\nexport default defineCodegenHoc({ wrap: 'withCard' })\n`
      )
      writeFileSync(
        join(root, 'messages/finance.ts'),
        `export const financeMessages = { en: { heading: 'Markets' }, zh: { heading: '行情' } }\nexport default defineCodegenMessages({ defaultLocale: 'en', catalogs: 'financeMessages' })\n`
      )
      writeFileSync(
        join(root, 'pages/markets.json'),
        JSON.stringify({
          id: 'markets',
          root: {
            id: 'shell',
            part: 'layout:shell',
            hocs: ['with-card'],
            children: [
              {
                id: 'heading',
                part: 'shadcn:text',
                props: { text: { $t: 'finance:heading' } },
                on: {
                  click: {
                    modifiers: [{ use: 'debounce', ms: 100 }],
                    steps: [{ schedule: 'frame', locale: 'zh' }]
                  },
                  visible: {
                    source: 'visible',
                    steps: [{ set: { store: 'ui', select: 'symbol' }, value: 'MSFT' }]
                  }
                }
              },
              {
                id: 'kline',
                part: 'chart:lightweight',
                hooks: [{ use: 'frame', as: 'f' }],
                bind: {
                  feed: { stream: 'quotes.live' },
                  frames: { hook: 'f', field: 'frames' }
                }
              },
              {
                id: 'echart',
                part: 'chart:echarts',
                bind: { data: { resource: 'quotes.list' } }
              },
              {
                id: 'shader-bg',
                part: 'graphics:shader'
              }
            ]
          }
        })
      )

      /** Scanned project & capability graph via PartHost pipelines. */
      const project = host.scan(root)
      const graph = host.graph(project)
      expect(graph.problems).toEqual([])
      expect(host.targets()).toEqual(['react'])

      /** Emitted files in prod mode (no `data-node` markers) via `host.codegen.emit`. */
      const outDir = join(root, '.generated')
      const files = host.codegen.emit(project, graph, { outDir, dev: false, target: 'react' })
      const wiring = files.get(join(outDir, 'wiring.ts')) ?? ''
      const pageTsx = files.get(join(outDir, 'pages/markets.tsx')) ?? ''

      expect(wiring).toContain('engine: engine_ui')
      expect(wiring).toContain(
        'new SubscriptionResource({ kind: "ws", url: "wss://quotes.example/ws" })'
      )
      expect(wiring).toContain('new I18nRuntime("en")')

      expect(pageTsx).toContain("from '@migaia/part-plugin-chart/echarts'")
      expect(pageTsx).toContain("from '@migaia/part-plugin-chart/lightweight'")
      expect(pageTsx).toContain("from '@migaia/part-plugin-graphics'")
      expect(pageTsx).not.toContain('@migaia/part-plugin-chart/vega')

      expect(pageTsx).toContain('useT(i18n)')
      expect(pageTsx).toContain('withCard(memo(')
      expect(pageTsx).toContain('useFrameCount()')
      expect(pageTsx).toContain('useSubscription(stream_quotes_live)')
      expect(pageTsx).toContain('useResource(read_quotes_list)')
      expect(pageTsx).toContain('waitSchedule("frame")')
      expect(pageTsx).toContain('i18n.setLocale("zh")')
      expect(pageTsx).toContain('useObserverEvent(obsRef, "visible"')
      expect(pageTsx).not.toContain('data-node=')
    } finally {
      await host.dispose()
      rmSync(root, { recursive: true, force: true })
    }
  })
})
