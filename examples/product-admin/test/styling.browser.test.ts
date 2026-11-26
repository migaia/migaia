/**
 * Real Chromium test proving `examples/product-admin` loads Tailwind v4 + shadcn theme CSS +
 * `themes/tianshu.ts` and switches dark/light tokens.
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, extname, join, resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { buildGraph, generate, scanProject } from '@migaia/part-host'
import { partTailwind, SHADCN_THEME_CSS_ID } from '@migaia/part-host/vite'
import { reactTarget } from '@migaia/part-plugin-react'

/** Canonical `examples/product-admin` directory. */
const PRODUCT_ADMIN_DIR = resolve(import.meta.dirname, '..')
/** Workspace root directory. */
const REPO_ROOT = resolve(import.meta.dirname, '../../..')
/** Root require for loading Vite and Playwright without extra package deps. */
const rootRequire = createRequire(join(REPO_ROOT, 'package.json'))
/** Package require rooted at `examples/product-admin` for React resolution. */
const exampleRequire = createRequire(join(PRODUCT_ADMIN_DIR, 'package.json'))

/** Temp directories removed after each test. */
const tempDirs: string[] = []

/** MIME types served by the local static file server for built assets. */
const MIME_BY_EXT: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8'
}

/** Builds ordered Vite `resolve.alias` entries for the temp-dir Chromium harness. */
function buildStyleTestAliases(): readonly {
  readonly find: string
  readonly replacement: string
}[] {
  /** Resolved `react` package root directory. */
  const reactDir = dirname(exampleRequire.resolve('react/package.json'))
  /** Resolved `react-dom` package root directory. */
  const reactDomDir = dirname(exampleRequire.resolve('react-dom/package.json'))
  return [
    { find: 'react/jsx-dev-runtime', replacement: join(reactDir, 'jsx-dev-runtime.js') },
    { find: 'react/jsx-runtime', replacement: join(reactDir, 'jsx-runtime.js') },
    { find: 'react-dom/client', replacement: join(reactDomDir, 'client.js') },
    { find: 'react-dom', replacement: join(reactDomDir, 'index.js') },
    { find: 'react', replacement: join(reactDir, 'index.js') },
    {
      find: SHADCN_THEME_CSS_ID,
      replacement: join(REPO_ROOT, 'packages/part-plugin-shadcn/src/theme.css')
    },
    {
      find: '@migaia/part-plugin-shadcn/ui/button',
      replacement: join(REPO_ROOT, 'packages/part-plugin-shadcn/dist/ui/button.js')
    }
  ]
}

/** Closes a Node HTTP server cleanly. */
function closeHttpServer(server: ReturnType<typeof createServer>): Promise<void> {
  const closed = Promise.withResolvers<void>()
  server.close(() => {
    closed.resolve()
  })
  return closed.promise
}

/** Starts a minimal local HTTP server serving built static files from `distDir`. */
async function startStaticServer(distDir: string): Promise<{
  readonly port: number
  readonly server: ReturnType<typeof createServer>
}> {
  /** Local Node HTTP server serving the Vite-built assets. */
  const server = createServer((req, res) => {
    const reqPath = (req.url ?? '/').split('?')[0]
    const relPath = reqPath === '/' ? 'index.html' : reqPath.replace(/^\/+/, '')
    const absPath = join(distDir, relPath)
    if (!existsSync(absPath)) {
      res.writeHead(404)
      res.end('Not Found')
      return
    }
    const contentType = MIME_BY_EXT[extname(absPath)] ?? 'application/octet-stream'
    res.writeHead(200, { 'content-type': contentType })
    res.end(readFileSync(absPath))
  })
  await new Promise<void>((resolveListen) => {
    server.listen(0, '127.0.0.1', resolveListen)
  })
  const addr = server.address()
  const port = typeof addr === 'object' && addr !== null ? addr.port : 0
  return { port, server }
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('examples/product-admin Chromium styling & theme tokens', () => {
  it('compiles Tailwind v4 + shadcn theme.css + themes/tianshu.ts and switches dark/light computed styles in Chromium', async () => {
    const outRoot = mkdtempSync(join(tmpdir(), 'product-admin-style-'))
    tempDirs.push(outRoot)
    const genDir = join(outRoot, 'gen')
    mkdirSync(genDir, { recursive: true })

    // 1. Scan & generate real `examples/product-admin` metadata (including `themes/tianshu.ts`).
    const project = await scanProject(PRODUCT_ADMIN_DIR)
    const graph = buildGraph(project)
    expect(graph.problems).toEqual([])
    generate(project, graph, { outDir: genDir, dev: true }, reactTarget)

    // Verify generated `theme.css` from `examples/product-admin/themes/tianshu.ts`.
    const themeCssFile = join(genDir, 'theme.css')
    expect(existsSync(themeCssFile)).toBe(true)
    const themeCss = readFileSync(themeCssFile, 'utf8')
    expect(themeCss).toContain('oklch(0.165 0.018 262)')
    expect(themeCss).toContain('oklch(0.985 0.004 250)')
    expect(themeCss).toContain('oklch(0.83 0.12 85)')

    // 2. Serve a real page using `@tailwindcss/vite` + `@migaia/part-plugin-shadcn/theme.css` + generated `theme.css` + real shadcn Button.
    writeFileSync(
      join(outRoot, 'index.html'),
      '<!doctype html><html><body><div id="root"></div><script type="module" src="/entry.tsx"></script></body></html>\n',
      'utf8'
    )
    writeFileSync(
      join(outRoot, 'entry.tsx'),
      `import '${SHADCN_THEME_CSS_ID}'
import './gen/theme.css'
import { createRoot } from 'react-dom/client'
import { Button } from '@migaia/part-plugin-shadcn/ui/button'

function Harness() {
  return (
    <div id="shell" className="grid gap-4 p-4 bg-background text-foreground">
      <Button id="primary-btn" variant="default">Create Product</Button>
    </div>
  )
}

createRoot(document.getElementById('root')!).render(<Harness />)
`,
      'utf8'
    )

    const vite = rootRequire('vite') as typeof import('vite')
    const pw = rootRequire('@playwright/test') as typeof import('@playwright/test')
    const distDir = join(outRoot, 'dist')
    await vite.build({
      root: outRoot,
      configFile: false,
      logLevel: 'silent',
      resolve: {
        alias: [...buildStyleTestAliases()]
      },
      build: {
        outDir: distDir,
        emptyOutDir: true
      },
      plugins: [...(partTailwind() as unknown as import('vite').PluginOption[])]
    })

    const staticServer = await startStaticServer(distDir)
    const browser = await pw.chromium.launch()
    const page = await browser.newPage()
    const errors: string[] = []
    page.on('pageerror', (err) => {
      errors.push(err.message)
    })

    try {
      await page.goto(`http://127.0.0.1:${staticServer.port}/`, { waitUntil: 'networkidle' })
      await page.waitForSelector('#primary-btn')

      const darkStyles = await page.evaluate(() => {
        const shell = document.querySelector('#shell')!
        const btn = document.querySelector('#primary-btn')!
        return {
          shellDisplay: getComputedStyle(shell).display,
          shellBg: getComputedStyle(shell).backgroundColor,
          btnBg: getComputedStyle(btn).backgroundColor
        }
      })

      expect(darkStyles.shellDisplay).toBe('grid')
      expect(darkStyles.btnBg).not.toBe('rgba(0, 0, 0, 0)')
      expect(darkStyles.btnBg).not.toBe('transparent')

      // Switch to light theme -> computed surface and primary button backgrounds change.
      await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'))
      const lightStyles = await page.evaluate(() => {
        const shell = document.querySelector('#shell')!
        const btn = document.querySelector('#primary-btn')!
        return {
          shellBg: getComputedStyle(shell).backgroundColor,
          btnBg: getComputedStyle(btn).backgroundColor
        }
      })
      expect(lightStyles.shellBg).not.toBe(darkStyles.shellBg)
      expect(lightStyles.btnBg).not.toBe(darkStyles.btnBg)
      expect(errors).toEqual([])
    } finally {
      await browser.close()
      await closeHttpServer(staticServer.server)
    }
  }, 45_000)
})
