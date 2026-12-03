import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildGraph, checkProject, generate, queryNode, scanProject } from '@migaia/part-host'
import { reactTarget } from '@migaia/part-plugin-react'
import { afterEach, describe, expect, it } from 'vitest'

/** Temporary workspace directories cleaned up after each test. */
const tempDirs: string[] = []

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** Creates a temporary workspace root with `<org>/<project>` and `<org>/<project>/studio`. */
function createSampleWorkspace(): { readonly appRoot: string; readonly studioRoot: string } {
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
    join(appRoot, 'part.config.ts'),
    `import { defineProjectConfig } from '@migaia/part-host'\nexport default defineProjectConfig({ plugins: ['layout', 'chart-lightweight', 'graphics'] })\n`
  )
  writeFileSync(
    join(appRoot, 'stores', 'filters.ts'),
    `import { defineStore } from '@migaia/part-host'\nexport const initial = { symbol: 'AAPL' }\nexport default defineStore({ initial: 'initial', scope: 'page' })\n`
  )
  writeFileSync(
    join(appRoot, 'pages', 'orders.json'),
    JSON.stringify({
      id: 'orders',
      root: {
        id: 'shell',
        part: 'layout:shell-grid',
        children: [
          { id: 'kline', part: 'chart-lightweight:chart', props: { height: 320 } },
          { id: 'hero-shader', part: 'graphics:shader', props: { fragment: 'void main(){}' } }
        ]
      }
    })
  )
  writeFileSync(
    join(studioRoot, 'part.project.json'),
    JSON.stringify({ org: 'acme', project: 'orders-app-studio', title: 'Studio', studio: true })
  )
  writeFileSync(
    join(studioRoot, 'part.config.ts'),
    `import { defineProjectConfig } from '@migaia/part-host'\nexport default defineProjectConfig({ plugins: ['layout', 'shadcn', 'studio'] })\n`
  )
  writeFileSync(
    join(studioRoot, 'pages', 'editor.json'),
    JSON.stringify({
      id: 'editor',
      root: {
        id: 'studio-shell',
        part: 'layout:shell-grid',
        children: [
          { id: 'save-btn', part: 'shadcn:button', props: { label: 'Save' } },
          { id: 'canvas', part: 'studio:canvas', props: { targetUrl: '/preview' } }
        ]
      }
    })
  )
  return { appRoot, studioRoot }
}

describe('shared part-host codegen for <org>/<project> and <org>/<project>/studio', () => {
  it('inspects, queries, and generates both target app (with charts/graphics) and self-hosted studio', async () => {
    /** Temporary workspace paths. */
    const { appRoot, studioRoot } = createSampleWorkspace()

    /** Inspection of target app `acme/orders-app`. */
    const appProject = await scanProject(appRoot)
    const appGraph = buildGraph(appProject)
    const appFindings = checkProject(appProject)
    expect(appProject.info.org).toBe('acme')
    expect(appProject.info.project).toBe('orders-app')
    expect(appGraph.problems).toEqual([])
    expect(appFindings.filter((f) => f.level === 'error')).toEqual([])

    /** Agent query on financial chart node in app. */
    const klineNode = queryNode(appGraph, 'orders', 'kline')
    expect(klineNode?.part?.key).toBe('part:chart-lightweight:chart')

    /** Inspection and codegen of self-hosted studio `acme/orders-app/studio`. */
    const studioProject = await scanProject(studioRoot)
    const studioGraph = buildGraph(studioProject)
    const studioFindings = checkProject(studioProject)
    expect(studioProject.info.studio).toBe(true)
    expect(studioGraph.problems).toEqual([])
    expect(studioFindings.filter((f) => f.level === 'error')).toEqual([])

    /** Generated studio TSX files via canonical `generate` + `reactTarget`. */
    const outDir = join(studioRoot, '.generated')
    const written = generate(studioProject, studioGraph, { outDir, dev: true }, reactTarget)
    expect(written.length).toBeGreaterThan(0)
    expect(existsSync(join(outDir, 'app.tsx'))).toBe(true)
  })
})
