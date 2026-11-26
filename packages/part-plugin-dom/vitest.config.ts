import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative, resolve } from 'node:path'
import { playwright } from '@vitest/browser-playwright'
import { defineConfig } from 'vitest/config'
import { checkProject, scanProject, type IPage } from '@migaia/part-host'
import { FRESH_DEPENDENCY_SCAN } from '../../scripts/vitest-dist-freshness.mjs'

/** Recursively scans `dir` for `.ts`/`.tsx` files exporting or registering legacy `*_SERVICE` symbols. */
function collectLegacyServiceMatches(dir: string, repoRoot: string, out: string[]): void {
  if (!existsSync(dir)) return
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    /** Full entry path. */
    const full = join(dir, entry.name)
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === '.generated') continue
      collectLegacyServiceMatches(full, repoRoot, out)
      continue
    }
    if (!entry.name.endsWith('.ts') && !entry.name.endsWith('.tsx')) continue
    /** UTF-8 source text inspected for legacy service symbols. */
    const text = readFileSync(full, 'utf8')
    /** Match `*_SERVICE` token declarations/registrations while ignoring `process.env.PARTOM_SERVICE`. */
    const lines = text.split(/\r?\n/)
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i]
      if (!/\b[A-Z][A-Z0-9_]*_SERVICE\b/.test(line)) continue
      if (line.includes('PARTOM_SERVICE')) continue
      out.push(`${relative(repoRoot, full)}:${i + 1}:${line.trim()}`)
    }
  }
}

/** Node-side browser command running `scanProject` + `checkProject` on a temporary page fixture. */
async function checkPageFixture(
  _ctx: unknown,
  page: IPage
): Promise<readonly { readonly level: 'error' | 'warning'; readonly path: string; readonly message: string }[]> {
  /** Temporary project directory hosting one minimal part and the supplied page JSON. */
  const root = mkdtempSync(join(tmpdir(), 'tianshu-dom-aria-check-'))
  try {
    mkdirSync(join(root, 'parts', 'box'), { recursive: true })
    mkdirSync(join(root, 'pages'), { recursive: true })
    writeFileSync(join(root, 'part.project.json'), JSON.stringify({ org: 'acme', project: 'dom-check' }))
    writeFileSync(
      join(root, 'parts', 'box', 'index.tsx'),
      "import { definePart } from '@migaia/part-host'\nexport default definePart({ component: 'Box', props: { id: 'string' }, container: true })\nexport function Box(props: any) { return props.children ?? null }\n"
    )
    writeFileSync(join(root, 'pages', `${page.id}.json`), JSON.stringify(page))
    /** Scanned project built from the temporary fixture. */
    const project = await scanProject(root)
    return checkProject(project)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

/** Node-side browser command scanning workspace package sources for legacy service registrations. */
function scanLegacyServices(): readonly string[] {
  /** Monorepo root directory two levels above `packages/part-plugin-dom`. */
  const repoRoot = resolve(import.meta.dirname, '..', '..')
  /** Packages root directory. */
  const packagesDir = join(repoRoot, 'packages')
  /** Collected file:line matches of legacy `*_SERVICE` registrations. */
  const matches: string[] = []
  for (const pkg of readdirSync(packagesDir, { withFileTypes: true })) {
    if (!pkg.isDirectory()) continue
    collectLegacyServiceMatches(join(packagesDir, pkg.name, 'src'), repoRoot, matches)
  }
  return matches
}

/** Browser tests run in Chromium; Node-only codegen/validation tests run in Node. */
export default defineConfig({
  optimizeDeps: { ...FRESH_DEPENDENCY_SCAN },
  test: {
    projects: [
      {
        test: {
          name: 'browser',
          include: [
            'test/**/*.browser.test.ts',
            'test/**/*.test.tsx',
            'test/features.test.ts'
          ],
          browser: {
            enabled: true,
            headless: true,
            screenshotFailures: false,
            provider: playwright(),
            instances: [{ browser: 'chromium' }],
            commands: {
              checkPageFixture,
              scanLegacyServices
            }
          }
        }
      },
      {
        test: {
          name: 'node',
          environment: 'node',
          include: ['test/**/*.node.test.ts', 'test/layout-regions.test.ts']
        }
      }
    ]
  }
})
