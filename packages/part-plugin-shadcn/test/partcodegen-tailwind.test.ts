import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build as viteBuild, resolveConfig, type PluginOption } from 'vite'
import { partCodegen, SHADCN_THEME_CSS_ID } from '@migaia/part-host/vite'
import type { IGenerateTarget } from '@migaia/part-host'
import { afterEach, describe, expect, it } from 'vitest'

/** Minimal deterministic codegen target emitting a Tailwind-styled `app.tsx` for real Vite builds. */
const STYLED_TARGET: IGenerateTarget = {
  name: 'styled-stub',
  emit(_project, _graph, options) {
    return new Map([
      [
        join(options.outDir, 'app.tsx'),
        'export function App() { return "<div class=\\"grid bg-primary text-primary-foreground\\">hi</div>" }\n'
      ]
    ])
  }
}

/** Temporary project directories cleaned up after each test. */
const tempDirs: string[] = []

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** Creates a minimal `<org>/<project>` workspace with optional `shadcn` plugin enabled. */
function makeWorkspace(enableShadcn: boolean): {
  readonly root: string
  readonly projectsRoot: string
  readonly outDir: string
} {
  /** Temporary root hosting `projects/acme/demo`. */
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'part-vite-tw-')))
  tempDirs.push(root)
  const projectDir = join(root, 'projects', 'acme', 'demo')
  mkdirSync(join(projectDir, 'pages'), { recursive: true })
  mkdirSync(join(projectDir, 'parts', 'box'), { recursive: true })
  writeFileSync(
    join(projectDir, 'part.project.json'),
    JSON.stringify({ org: 'acme', project: 'demo' })
  )
  writeFileSync(
    join(projectDir, 'part.config.ts'),
    `import { defineProjectConfig } from '@migaia/part-host'\nexport default defineProjectConfig({ plugins: ${enableShadcn ? "['shadcn']" : '[]'} })\n`
  )
  writeFileSync(
    join(projectDir, 'parts', 'box', 'index.tsx'),
    `import { definePart } from '@migaia/part-host'\nexport default definePart({ component: 'Box', props: {}, events: [] })\nexport function Box() { return null }\n`
  )
  writeFileSync(
    join(projectDir, 'pages', 'home.json'),
    JSON.stringify({ id: 'home', route: '/', root: { id: 'root', part: 'box' } })
  )
  return { root, projectsRoot: join(root, 'projects'), outDir: join(root, '.generated') }
}

describe('partCodegen Tailwind v4 and shadcn theme CSS real Vite integration', () => {
  it('registers @tailwindcss/vite inside real vite.resolveConfig and compiles theme CSS on vite.build', async () => {
    /** Temporary workspace with `shadcn` enabled. */
    const ws = makeWorkspace(true)
    /** HTML entry importing the generated `app.tsx`. */
    const entryHtml = join(ws.root, 'index.html')
    writeFileSync(
      entryHtml,
      '<!doctype html><html><body><script type="module" src="./.generated-build/acme/demo/app.tsx"></script></body></html>'
    )
    const plugins = partCodegen({
      projectsRoot: ws.projectsRoot,
      outDir: ws.outDir,
      target: STYLED_TARGET
    }) as unknown as PluginOption

    /** Real Vite resolved config verifying `@tailwindcss/vite` plugins are flattened and active. */
    const resolved = await resolveConfig(
      { root: ws.root, configFile: false, plugins: [plugins], logLevel: 'silent' },
      'build'
    )
    const pluginNames = resolved.plugins.map((p) => p.name)
    expect(pluginNames).toContain('part-codegen')
    expect(pluginNames.some((n) => n.startsWith('@tailwindcss/vite'))).toBe(true)

    /**
     * Real Vite production build compiling Tailwind utilities +
     * `@migaia/part-plugin-shadcn/theme.css`.
     */
    const themeCssPath = fileURLToPath(new URL('../src/theme.css', import.meta.url))
    const output = await viteBuild({
      root: ws.root,
      configFile: false,
      plugins: [plugins],
      logLevel: 'silent',
      resolve: { alias: { [SHADCN_THEME_CSS_ID]: themeCssPath } },
      build: { write: false, rollupOptions: { input: entryHtml } }
    })
    const bundles = Array.isArray(output) ? output : [output]
    const cssChunks: string[] = []
    for (const b of bundles) {
      if (!('output' in b)) continue
      for (const item of b.output) {
        if (item.type === 'asset' && item.fileName.endsWith('.css')) {
          cssChunks.push(String(item.source))
        }
      }
    }
    /** Combined compiled CSS emitted by Vite + Tailwind v4. */
    const css = cssChunks.join('\n')
    expect(css).toContain('--background')
    expect(css).toMatch(/oklch\((0?\.165|16\.5%)\s+0?\.018\s+262\)/)
    expect(css).toContain('display:grid')
  })

  it('does not inject shadcn theme CSS when shadcn plugin is not enabled', async () => {
    const ws = makeWorkspace(false)
    const [codegenPlugin] = partCodegen({
      projectsRoot: ws.projectsRoot,
      outDir: ws.outDir,
      target: STYLED_TARGET
    })
    await codegenPlugin.configResolved?.({ command: 'serve' })
    const plainAppPath = join(ws.outDir, 'acme', 'demo', 'app.tsx')
    const out = codegenPlugin.transform?.('export function App() { return null }\n', plainAppPath)
    expect(out).toBeNull()
    expect(SHADCN_THEME_CSS_ID).toBe('@migaia/part-plugin-shadcn/theme.css')
  })
})
