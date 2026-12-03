import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  buildProdStaticApp,
  compileProjectTailwindCss,
  escapeCssClassSelector,
  HostErrorCode,
  verifyTailwindClassCoverage
} from '../src/index.ts'

/** Temporary directories removed after each test. */
const temps: string[] = []

afterEach(() => {
  while (temps.length > 0) {
    const dir = temps.pop()
    if (dir !== undefined) rmSync(dir, { recursive: true, force: true })
  }
})

/** Creates a minimal runnable temp Tianshu project with store, part, and page. */
function createTempAppProject(): string {
  const root = mkdtempSync(join(tmpdir(), 'tianshu-prod-build-app-'))
  temps.push(root)
  mkdirSync(join(root, 'stores'), { recursive: true })
  mkdirSync(join(root, 'parts', 'hero-card'), { recursive: true })
  mkdirSync(join(root, 'pages'), { recursive: true })

  writeFileSync(
    join(root, 'part.project.json'),
    JSON.stringify({ org: 'acme', workspace: 'demo', project: 'static-app' }),
    'utf8'
  )
  writeFileSync(
    join(root, 'stores', 'counter.ts'),
    `import { defineStore } from '@migaia/part-host'
export default defineStore({ initial: 'initial' })
export const initial = { heading: 'Hello Production' }
`,
    'utf8'
  )
  writeFileSync(
    join(root, 'parts', 'hero-card', 'index.tsx'),
    `import { definePart } from '@migaia/part-host'
export default definePart({ component: 'HeroCard', props: { heading: 'string' }, events: [] })
export function HeroCard(props: { readonly heading?: string }) {
  return <section className="flex flex-col gap-4 p-6">{props.heading}</section>
}
`,
    'utf8'
  )
  writeFileSync(
    join(root, 'pages', 'home.json'),
    JSON.stringify({
      id: 'home',
      route: '/',
      root: {
        id: 'hero-node',
        part: 'hero-card',
        bind: { heading: { store: 'counter', select: 'heading' } }
      }
    }),
    'utf8'
  )
  return root
}

describe('canonical production build & Tailwind CSS pipeline', () => {
  it('compiles Tailwind v4 utility classes from project roots via compileProjectTailwindCss', async () => {
    const root = createTempAppProject()
    const css = await compileProjectTailwindCss({
      roots: [root],
      resolveFrom: root
    })
    expect(css).toContain('.flex')
    expect(css).toContain('.flex-col')
    expect(css).toContain('.gap-4')
    expect(css).toContain('.p-6')
  })

  it('scans comma-containing arbitrary Tailwind v4 classes via @tailwindcss/oxide and passes coverage', async () => {
    const root = createTempAppProject()
    writeFileSync(
      join(root, 'pages', 'home.json'),
      JSON.stringify({
        id: 'home',
        route: '/',
        root: {
          id: 'hero-node',
          part: 'hero-card',
          className:
            'grid md:grid-cols-[minmax(0,1fr)_minmax(440px,520px)] lg:grid-cols-[minmax(0,1fr)_280px] w-[min(400px,calc(100vw-48px))]',
          bind: { heading: { store: 'counter', select: 'heading' } }
        }
      }),
      'utf8'
    )
    const css = await compileProjectTailwindCss({
      roots: [root],
      resolveFrom: root
    })
    for (const cls of [
      'md:grid-cols-[minmax(0,1fr)_minmax(440px,520px)]',
      'lg:grid-cols-[minmax(0,1fr)_280px]',
      'w-[min(400px,calc(100vw-48px))]'
    ]) {
      expect(css).toContain(escapeCssClassSelector(cls))
    }
    const coverage = verifyTailwindClassCoverage([root], css)
    expect(coverage.missing).toEqual([])
    expect(coverage.checked).toBeGreaterThanOrEqual(4)
  })

  it('fails class coverage check when an arbitrary or variant className token has no generated CSS rule', async () => {
    const root = createTempAppProject()
    writeFileSync(
      join(root, 'pages', 'home.json'),
      JSON.stringify({
        id: 'home',
        route: '/',
        root: {
          id: 'hero-node',
          part: 'hero-card',
          className: 'w-[min(400px,calc(100vw-48px))]',
          bind: { heading: { store: 'counter', select: 'heading' } }
        }
      }),
      'utf8'
    )
    const droppedCoverage = verifyTailwindClassCoverage([root], '.flex { display: flex; }')
    expect(droppedCoverage.missing).toContain('w-[min(400px,calc(100vw-48px))]')

    writeFileSync(
      join(root, 'pages', 'home.json'),
      JSON.stringify({
        id: 'home',
        route: '/',
        root: {
          id: 'hero-node',
          part: 'hero-card',
          className: 'nonexistent-utility-[broken,value]',
          bind: { heading: { store: 'counter', select: 'heading' } }
        }
      }),
      'utf8'
    )
    await expect(
      compileProjectTailwindCss({
        roots: [root],
        resolveFrom: root
      })
    ).rejects.toMatchObject({
      code: HostErrorCode.METADATA_PROBLEMS
    })
  })

  it('builds a runnable static React app with hashed JS/CSS and zero definePart/defineStore metadata', async () => {
    const projectDir = createTempAppProject()
    const outDir = mkdtempSync(join(tmpdir(), 'tianshu-prod-build-out-'))
    temps.push(outDir)

    const result = await buildProdStaticApp({
      projectDir,
      outDir,
      basePath: '/t/acme/w/demo/p/static-app/envs/staging/',
      title: 'Acme Static App'
    })

    expect(result.outDir).toBe(outDir)
    expect(existsSync(result.indexHtmlPath)).toBe(true)

    const paths = result.files.map((f) => f.path)
    const jsFiles = result.files.filter(
      (f) => f.path.startsWith('assets/') && f.path.endsWith('.js')
    )
    const cssFiles = result.files.filter(
      (f) => f.path.startsWith('assets/') && f.path.endsWith('.css')
    )
    expect(paths).toContain('index.html')
    expect(jsFiles.length).toBeGreaterThan(0)
    expect(cssFiles.length).toBeGreaterThan(0)

    const html = readFileSync(result.indexHtmlPath, 'utf8')
    expect(html).toContain('<title>Acme Static App</title>')
    expect(html).toContain('/t/acme/w/demo/p/static-app/envs/staging/assets/')
    expect(html).toContain('<div id="root"></div>')

    const decoder = new TextDecoder()
    const jsBundle = jsFiles.map((f) => decoder.decode(f.content)).join('\n')
    const cssBundle = cssFiles.map((f) => decoder.decode(f.content)).join('\n')

    expect(jsBundle).toContain('Hello Production')
    expect(jsBundle).not.toContain('definePart')
    expect(jsBundle).not.toContain('defineStore')
    expect(jsBundle).not.toContain('data-node')
    expect(jsBundle).not.toContain('part:hero-card')
    expect(jsBundle).not.toContain('store:counter')
    expect(cssBundle).toContain('.flex')
    expect(cssBundle).toContain('.gap-4')
  }, 30000)

  it('resolves @migaia/* subpath exports such as @migaia/part-plugin-shadcn/parts/stack and router runtime', async () => {
    const projectDir = createTempAppProject()
    writeFileSync(
      join(projectDir, 'part.config.ts'),
      `export default { plugins: ['shadcn', 'router-react-router'], router: 'react-router' }\n`,
      'utf8'
    )
    writeFileSync(
      join(projectDir, 'pages', 'home.json'),
      JSON.stringify({
        id: 'home',
        route: '/',
        root: {
          id: 'root-stack',
          part: 'shadcn:stack',
          props: { direction: 'col', gap: '4' },
          children: [
            {
              id: 'hero-node',
              part: 'hero-card',
              bind: { heading: { store: 'counter', select: 'heading' } }
            }
          ]
        }
      }),
      'utf8'
    )
    const outDir = mkdtempSync(join(tmpdir(), 'tianshu-prod-subpath-out-'))
    temps.push(outDir)

    const result = await buildProdStaticApp({ projectDir, outDir })
    expect(existsSync(result.indexHtmlPath)).toBe(true)
    const jsFiles = result.files.filter(
      (f) => f.path.startsWith('assets/') && f.path.endsWith('.js')
    )
    expect(jsFiles.length).toBeGreaterThan(0)
  }, 30000)

  it('compiles the utility classes used inside every plugin part the project loads', async () => {
    const projectDir = createTempAppProject()
    writeFileSync(
      join(projectDir, 'part.config.ts'),
      `export default { plugins: ['shadcn', 'layout'] }\n`,
      'utf8'
    )
    writeFileSync(
      join(projectDir, 'pages', 'home.json'),
      JSON.stringify({
        id: 'home',
        route: '/',
        root: {
          id: 'side',
          part: 'layout:scale-region',
          props: { axis: 'x', minWidth: 200 },
          children: [{ id: 'hero-node', part: 'hero-card' }]
        }
      }),
      'utf8'
    )
    const outDir = mkdtempSync(join(tmpdir(), 'tianshu-prod-plugin-css-out-'))
    temps.push(outDir)

    const result = await buildProdStaticApp({ projectDir, outDir })
    const css = result.files.find((f) => f.path.startsWith('assets/') && f.path.endsWith('.css'))
    expect(css).toBeDefined()
    const cssBundle = readFileSync(join(outDir, css?.path ?? ''), 'utf8')
    // The scale region's separator classes live only in the layout plugin's part source.
    expect(cssBundle).toContain('cursor-col-resize')
    expect(cssBundle).toContain(escapeCssClassSelector('bg-border/40'))
  }, 30000)

  it('derives <title> and <html lang> dynamically from project metadata instead of temp dir basename or hardcoded zh-CN', async () => {
    const projectDir = createTempAppProject()
    mkdirSync(join(projectDir, 'messages'), { recursive: true })
    writeFileSync(
      join(projectDir, 'part.project.json'),
      JSON.stringify({
        org: 'acme',
        workspace: 'demo',
        project: 'orders-admin',
        title: 'Orders Console'
      }),
      'utf8'
    )
    writeFileSync(
      join(projectDir, 'messages', 'common.ts'),
      `import { defineMessages } from '@migaia/part-host'
export const catalogs = { en: { hello: 'Hello' }, zh: { hello: '你好' } } as const
export default defineMessages({ catalogs: 'catalogs', defaultLocale: 'en' })
`,
      'utf8'
    )
    const outDirEn = mkdtempSync(join(tmpdir(), 'tianshu-prod-meta-en-'))
    temps.push(outDirEn)

    const resEn = await buildProdStaticApp({ projectDir, outDir: outDirEn })
    const htmlEn = readFileSync(resEn.indexHtmlPath, 'utf8')
    expect(htmlEn).toContain('<html lang="en">')
    expect(htmlEn).toContain('<title>Orders Console</title>')
    expect(htmlEn).not.toContain('tianshu-prod-build-app-')

    // Switch defaultLocale to 'zh' -> <html lang="zh-CN">
    writeFileSync(
      join(projectDir, 'messages', 'common.ts'),
      `import { defineMessages } from '@migaia/part-host'
export const catalogs = { en: { hello: 'Hello' }, zh: { hello: '你好' } } as const
export default defineMessages({ catalogs: 'catalogs', defaultLocale: 'zh' })
`,
      'utf8'
    )
    const outDirZh = mkdtempSync(join(tmpdir(), 'tianshu-prod-meta-zh-'))
    temps.push(outDirZh)
    const resZh = await buildProdStaticApp({ projectDir, outDir: outDirZh })
    const htmlZh = readFileSync(resZh.indexHtmlPath, 'utf8')
    expect(htmlZh).toContain('<html lang="zh-CN">')
    expect(htmlZh).toContain('<title>Orders Console</title>')
  }, 30000)

  it('wires declarative part.config.ts boot hooks into the production static bundle entry', async () => {
    const projectDir = createTempAppProject()
    mkdirSync(join(projectDir, 'helpers'), { recursive: true })
    writeFileSync(
      join(projectDir, 'helpers', 'startup.ts'),
      `import { defineHelper } from '@migaia/part-host'
export function startRuntimeBoot(ctx: { readonly options?: { readonly marker?: string } }): void {
  ;(globalThis as Record<string, unknown>).__BOOT_MARKER__ = ctx.options?.marker ?? ''
}
export default defineHelper({})
`,
      'utf8'
    )
    writeFileSync(
      join(projectDir, 'part.config.ts'),
      `import { defineProjectConfig } from '@migaia/part-host'
export default defineProjectConfig({
  boot: {
    hooks: [{ helper: 'startup', run: 'startRuntimeBoot', stores: ['counter'], options: { marker: 'BOOT_HOOK_OK' } }]
  }
})
`,
      'utf8'
    )
    const outDir = mkdtempSync(join(tmpdir(), 'tianshu-prod-boot-out-'))
    temps.push(outDir)

    const result = await buildProdStaticApp({ projectDir, outDir })
    const decoder = new TextDecoder()
    const jsBundle = result.files
      .filter((f) => f.path.startsWith('assets/') && f.path.endsWith('.js'))
      .map((f) => decoder.decode(f.content))
      .join('\n')
    expect(jsBundle).toContain('BOOT_HOOK_OK')
  }, 30000)
})
