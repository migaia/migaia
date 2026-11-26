import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import type { IGenerateTarget } from '../src/emit/index.ts'
import {
  HostErrorCode,
  buildGraph,
  checkProject,
  generate,
  queryImpact,
  scanProject
} from '../src/index.ts'

/** Repo root used to load root Vite and sibling built packages. */
const REPO_ROOT = resolve(import.meta.dirname, '../../..')

/** Node require rooted at the workspace root package.json. */
const rootRequire = createRequire(join(REPO_ROOT, 'package.json'))

/** Temporary directories removed after each test. */
const temps: string[] = []

afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** Dynamically loads `reactTarget` from `@migaia/part-plugin-react/dist`. */
async function loadReactTarget(): Promise<IGenerateTarget> {
  const url = pathToFileURL(join(REPO_ROOT, 'packages/part-plugin-react/dist/index.js')).href
  const mod = (await import(url)) as { readonly reactTarget: IGenerateTarget }
  return mod.reactTarget
}

/**
 * Creates a project with `ORDER_LOCKED` and `ORDER_FAILED` error codes, i18n messages, and catch
 * chain.
 */
function createAppErrorProject(): string {
  /** Temporary project root. */
  const root = mkdtempSync(join(tmpdir(), 'tianshu-app-errors-'))
  temps.push(root)
  mkdirSync(join(root, 'stores'), { recursive: true })
  mkdirSync(join(root, 'errors'), { recursive: true })
  mkdirSync(join(root, 'messages'), { recursive: true })
  mkdirSync(join(root, 'effects'), { recursive: true })
  mkdirSync(join(root, 'parts', 'btn'), { recursive: true })
  mkdirSync(join(root, 'pages'), { recursive: true })

  writeFileSync(join(root, 'part.project.json'), JSON.stringify({ org: 'acme', project: 'errs' }))
  writeFileSync(
    join(root, 'stores', 'orders.ts'),
    `import { defineStore } from '@migaia/part-host'\nexport default defineStore({ initial: 'initial' })\nexport const initial = { caught: '' }\n`
  )
  writeFileSync(
    join(root, 'messages', 'errors.ts'),
    `import { defineMessages } from '@migaia/part-host'\nexport default defineMessages({ defaultLocale: 'en', catalogs: 'catalogs' })\nexport const catalogs = { en: { orderLocked: 'Order is locked', orderFailed: 'Order failed unexpectedly' } }\n`
  )
  writeFileSync(
    join(root, 'errors', 'orders.ts'),
    `import { defineErrors } from '@migaia/part-host'\nexport default defineErrors({ source: 'acme.orders', codes: { ORDER_LOCKED: { message: 'errors:orderLocked', severity: 'warning', report: true }, ORDER_FAILED: { message: 'errors:orderFailed', severity: 'error', report: true } } })\n`
  )
  writeFileSync(
    join(root, 'effects', 'advance.ts'),
    [
      `import { defineEffect } from '@migaia/part-host'`,
      `export default defineEffect({ run: 'runAdvance', reads: [], writes: [], resources: [], raises: ['ORDER_LOCKED', 'ORDER_FAILED'] })`,
      `export function runAdvance(ctx: any) {`,
      `  const orig = new Error('row locked in db')`,
      `  if (ctx.detail === 'fail') ctx.raise('ORDER_FAILED', { cause: orig })`,
      `  ctx.raise('ORDER_LOCKED', { cause: orig })`,
      `}`,
      ''
    ].join('\n')
  )
  writeFileSync(
    join(root, 'parts', 'btn', 'index.tsx'),
    `import { definePart } from '@migaia/part-host'\nexport default definePart({ component: 'Btn', props: { text: 'string' }, events: ['press'] })\nexport function Btn(props: { readonly text?: string; readonly onPress?: (detail?: unknown) => void }) { return <button onClick={() => props.onPress?.('lock')}>{props.text}</button> }\n`
  )
  writeFileSync(
    join(root, 'pages', 'orders.json'),
    JSON.stringify({
      id: 'orders',
      route: '/',
      root: {
        id: 'advance-btn',
        part: 'btn',
        bind: { text: { store: 'orders', select: 'caught' } },
        on: {
          press: {
            steps: [
              {
                effect: 'advance',
                catch: [
                  {
                    code: 'ORDER_LOCKED',
                    steps: [
                      {
                        set: { store: 'orders', select: 'caught' },
                        value: { $error: 'code' }
                      }
                    ]
                  }
                ]
              }
            ]
          }
        }
      }
    })
  )
  return root
}

describe('application error code units, graph edges, contract checks, and catch/outlet execution', () => {
  it('raises AppError with original cause, routes matched catch by code, and forwards unmatched errors to error sink with i18n', async () => {
    const root = createAppErrorProject()
    const project = await scanProject(root)
    const graph = buildGraph(project)
    expect(graph.problems).toEqual([])
    expect(checkProject(project).filter((f) => f.level === 'error')).toEqual([])

    // Graph records both `raises` and `handles` edges for ORDER_LOCKED.
    const impact = queryImpact(graph, 'errors:orders#ORDER_LOCKED')
    expect(impact?.direct.some((d) => d.edge === 'raises' && d.unit.key === 'effect:advance')).toBe(
      true
    )
    expect(
      impact?.direct.some((d) => d.edge === 'handles' && d.unit.key === 'node:orders/advance-btn')
    ).toBe(true)

    // Generate wiring + page and verify runtime behavior via Vite ssrLoadModule.
    const outDir = join(root, '.generated')
    const reactTarget = await loadReactTarget()
    generate(project, graph, { outDir, dev: false }, reactTarget)

    const pageCode = readFileSync(join(outDir, 'pages', 'orders.tsx'), 'utf8')
    expect(pageCode).toContain('=== "ORDER_LOCKED"')
    expect(pageCode).toContain('reportAppError(__unhandled, i18n)')

    const vite = rootRequire('vite') as {
      readonly createServer: (config: Record<string, unknown>) => Promise<{
        ssrLoadModule: (id: string) => Promise<Record<string, unknown>>
        close: () => Promise<void>
      }>
    }
    const server = await vite.createServer({
      root,
      logLevel: 'silent',
      server: { middlewareMode: true },
      resolve: {
        alias: {
          '@migaia/part-host': join(REPO_ROOT, 'packages/part-host/dist/define.js'),
          '@migaia/part-runtime/shell': join(
            REPO_ROOT,
            'packages/part-runtime/dist/shell/index.js'
          ),
          '@migaia/part-runtime': join(REPO_ROOT, 'packages/part-runtime/dist/index.js'),
          '@migaia/part-plugin-dom': join(REPO_ROOT, 'packages/part-plugin-dom/dist/index.js'),
          '@migaia/part-plugin-react/runtime': join(
            REPO_ROOT,
            'packages/part-plugin-react/dist/runtime/index.js'
          ),
          '@migaia/part-plugin-react/shell': join(
            REPO_ROOT,
            'packages/part-plugin-react/dist/shell/index.js'
          )
        }
      }
    })
    try {
      const wiring = (await server.ssrLoadModule(join(outDir, 'wiring.ts'))) as {
        readonly run_advance: (detail?: unknown) => void
        readonly i18n: { readonly t: (key: string) => string }
      }
      const shellMod = (await server.ssrLoadModule(
        join(REPO_ROOT, 'packages/part-runtime/dist/shell/index.js')
      )) as {
        readonly registerErrorSink: (fn: (err: unknown) => void) => () => void
        readonly reportAppError: (err: unknown, i18n?: unknown) => void
      }

      // 1. Effect `ctx.raise('ORDER_LOCKED', { cause })` preserves code, source, messageKey, and cause.
      let caughtLocked: unknown
      try {
        wiring.run_advance('lock')
      } catch (err) {
        caughtLocked = err
      }
      expect(caughtLocked).toBeInstanceOf(Error)
      expect((caughtLocked as { readonly code?: string }).code).toBe('ORDER_LOCKED')
      expect((caughtLocked as { readonly source?: string }).source).toBe('acme.orders')
      expect(((caughtLocked as Error).cause as Error)?.message).toBe('row locked in db')

      // 2. Unmatched ORDER_FAILED reported via reportAppError receives localized message from i18n.
      const reported: { readonly code?: string; readonly message?: string }[] = []
      const unsub = shellMod.registerErrorSink((err) => {
        reported.push(err as { readonly code?: string; readonly message?: string })
      })
      try {
        let caughtFailed: unknown
        try {
          wiring.run_advance('fail')
        } catch (err) {
          caughtFailed = err
        }
        shellMod.reportAppError(caughtFailed, wiring.i18n)
        expect(reported).toHaveLength(1)
        expect(reported[0].code).toBe('ORDER_FAILED')
        expect(reported[0].message).toContain('Order failed unexpectedly')
      } finally {
        unsub()
      }
    } finally {
      await server.close()
    }
  }, 30000)

  it('rejects duplicate error codes, catch references to unknown codes, and undeclared effect raises', async () => {
    const root = createAppErrorProject()
    // 1. Duplicate code across two errors/*.ts files.
    writeFileSync(
      join(root, 'errors', 'extra.ts'),
      `import { defineErrors } from '@migaia/part-host'\nexport default defineErrors({ source: 'acme.extra', codes: { ORDER_LOCKED: { message: 'errors:dup', severity: 'error', report: true } } })\n`
    )
    // 2. Effect raises a code not listed in its `raises`.
    writeFileSync(
      join(root, 'effects', 'advance.ts'),
      `import { defineEffect } from '@migaia/part-host'\nexport default defineEffect({ run: 'runAdvance', reads: [], writes: [], resources: [], raises: [] })\nexport function runAdvance(ctx: any) { ctx.raise('ORDER_LOCKED') }\n`
    )
    // 3. Event chain catch references a non-existent code.
    writeFileSync(
      join(root, 'pages', 'orders.json'),
      JSON.stringify({
        id: 'orders',
        route: '/',
        root: {
          id: 'advance-btn',
          part: 'btn',
          on: {
            press: {
              steps: [
                {
                  effect: 'advance',
                  catch: [{ code: 'NO_SUCH_CODE', steps: [] }]
                }
              ]
            }
          }
        }
      })
    )

    const project = await scanProject(root)
    const errors = checkProject(project).filter((f) => f.level === 'error')
    expect(errors.some((e) => e.message.includes(HostErrorCode.DUPLICATE_ERROR_CODE))).toBe(true)
    expect(errors.some((e) => e.message.includes(HostErrorCode.UNDECLARED_ERROR_RAISE))).toBe(true)
    expect(errors.some((e) => e.message.includes(HostErrorCode.UNKNOWN_ERROR_CODE))).toBe(true)
  })
})
