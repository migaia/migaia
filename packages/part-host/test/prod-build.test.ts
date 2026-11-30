import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { buildProdStaticApp, compileProjectTailwindCss } from '../src/index.ts'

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
})
