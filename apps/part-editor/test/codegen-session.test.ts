import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chartPlugins } from '@migaia/part-plugin-chart'
import { graphicsPlugin } from '@migaia/part-plugin-graphics'
import { afterEach, describe, expect, it } from 'vitest'
import { EditorCodegenSession, resolveStudioWorkspace } from '../src/codegen-session.ts'

/** Temporary workspace directories cleaned up after each test. */
const tempDirs: string[] = []

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** Creates a temporary workspace root with `<org>/<project>` and `<org>/<project>/studio`. */
function createSampleWorkspace(): string {
  /** Workspace root directory. */
  const root = mkdtempSync(join(tmpdir(), 'part-editor-session-'))
  tempDirs.push(root)
  /** Target app root `acme/orders-app`. */
  const appRoot = join(root, 'acme', 'orders-app')
  /** Self-hosted studio root `acme/orders-app/studio`. */
  const studioRoot = join(appRoot, 'studio')

  mkdirSync(join(appRoot, 'stores'), { recursive: true })
  mkdirSync(join(appRoot, 'pages'), { recursive: true })
  mkdirSync(join(studioRoot, 'pages'), { recursive: true })

  writeFileSync(
    join(appRoot, 'part.project.json'),
    JSON.stringify({ org: 'acme', project: 'orders-app', title: 'Orders App' })
  )
  writeFileSync(
    join(appRoot, 'stores', 'filters.ts'),
    `import { defineCodegenStore } from '@migaia/part-host/sdk'\nexport const initial = { symbol: 'AAPL' }\nexport default defineCodegenStore({ initial: 'initial', scope: 'page' })\n`
  )
  writeFileSync(
    join(appRoot, 'pages', 'orders.json'),
    JSON.stringify({
      id: 'orders',
      root: {
        id: 'shell',
        part: 'layout:shell',
        children: [
          { id: 'kline', part: 'chart:lightweight', props: { height: 320 } },
          { id: 'hero-shader', part: 'graphics:shader', props: { fragment: 'void main(){}' } }
        ]
      }
    })
  )
  writeFileSync(
    join(studioRoot, 'pages', 'editor.json'),
    JSON.stringify({
      id: 'editor',
      root: {
        id: 'studio-shell',
        part: 'layout:shell',
        children: [
          { id: 'save-btn', part: 'shadcn:button', props: { label: 'Save' } },
          { id: 'canvas', part: 'studio:canvas', props: { targetUrl: '/preview' } }
        ]
      }
    })
  )
  return root
}

describe('EditorCodegenSession (<org>/<project> + <org>/<project>/studio)', () => {
  it('enforces <org>/<project>/studio paths and rejects traversal slugs', () => {
    /** Valid resolved paths. */
    const paths = resolveStudioWorkspace('/tmp/ws', 'acme', 'orders-app')
    expect(paths.appRoot).toBe('/tmp/ws/acme/orders-app')
    expect(paths.studioRoot).toBe('/tmp/ws/acme/orders-app/studio')
    expect(() => resolveStudioWorkspace('/tmp/ws', '../escape', 'orders-app')).toThrow(RangeError)
  })

  it('inspects, queries, and generates both target app (with charts/graphics) and self-hosted studio', async () => {
    /** Temporary workspace root. */
    const ws = createSampleWorkspace()
    /** Open editor session with configurable chart & graphics plugins attached. */
    const session = await EditorCodegenSession.open(ws, 'acme', 'orders-app', [
      ...chartPlugins({ echarts: true, lightweight: true, vega: true, recharts: true }),
      graphicsPlugin({ shader: true, scene: true, useCanvas: true })
    ])
    try {
      /** Inspection of target app `acme/orders-app`. */
      const appInfo = session.inspect('app')
      expect(appInfo.project.info.org).toBe('acme')
      expect(appInfo.project.info.project).toBe('orders-app')
      expect(appInfo.findings.filter((f) => f.level === 'error')).toEqual([])

      /** Agent query on financial chart node in app. */
      const klineNode = session.query('app', {
        kind: 'node',
        pageId: 'orders',
        nodeId: 'kline'
      }) as {
        readonly part?: { readonly id: string; readonly library?: string; readonly path: string }
      }
      expect(klineNode.part?.id).toBe('chart:lightweight')
      expect(klineNode.part?.library).toBe('chart')
      expect(klineNode.part?.path).toBe('@migaia/part-plugin-chart/lightweight')

      /** Inspection and codegen of self-hosted studio `acme/orders-app/studio`. */
      const studioInfo = session.inspect('studio')
      expect(studioInfo.project.info.studio).toBe(true)
      expect(studioInfo.findings.filter((f) => f.level === 'error')).toEqual([])

      /** Generated studio TSX files. */
      const generated = session.generate('studio', { dev: true })
      expect(generated.ok).toBe(true)
      expect(generated.written.length).toBeGreaterThan(0)
      expect(existsSync(join(session.paths.studioRoot, '.generated', 'app.tsx'))).toBe(true)
    } finally {
      await session.dispose()
    }
  })
})
