/** Real Chromium acceptance test for `defineTheme` CSS custom properties and `{ $asset }` bindings. */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { buildGraph, generate, scanProject } from '@migaia/part-host'
import { reactTarget } from '../src/index.ts'
import {
  cleanupTemps,
  launchProjectInBrowser,
  makeTempProject,
  writeFile
} from './helpers/browser-harness.ts'

/** Temporary project directories removed after each test. */
const temps: string[] = []

afterEach(() => {
  cleanupTemps(temps)
})

describe('defineTheme CSS variables and $asset bindings', () => {
  it('applies generated theme CSS tokens in Chromium and resolves $asset for dev vs prod', async () => {
    const root = makeTempProject(temps, 'part-theme-asset-')
    writeFile(root, 'part.project.json', JSON.stringify({ org: 'demo', project: 'theme-asset' }))

    writeFile(
      root,
      'themes/tianshu.ts',
      `import { defineTheme } from '@migaia/part-host'
export default defineTheme({
  default: 'dark',
  system: true,
  tokens: {
    dark: {
      '--bg-surface': 'rgb(20, 24, 34)',
      '--accent-gold': 'rgb(220, 190, 110)'
    },
    light: {
      '--bg-surface': 'rgb(248, 249, 252)',
      '--accent-gold': 'rgb(160, 120, 30)'
    }
  }
})
`
    )
    writeFile(
      root,
      'parts/hero.tsx',
      `import { definePart } from '@migaia/part-host'
export function Hero({ logoUrl }: { logoUrl?: string }) {
  return (
    <div id="hero" style={{ backgroundColor: 'var(--bg-surface)', color: 'var(--accent-gold)' }}>
      <span id="logo-url">{logoUrl}</span>
    </div>
  )
}
export default definePart({ component: 'Hero', props: { logoUrl: 'string' }, events: [] })
`
    )
    writeFile(
      root,
      'pages/home.json',
      JSON.stringify({
        id: 'home',
        route: '/',
        root: {
          id: 'hero',
          part: 'hero',
          bind: { logoUrl: { $asset: 'sha256-abc123' } }
        }
      })
    )

    // 1. Verify prod codegen resolves $asset to public /assets/<hash> base.
    const proj = await scanProject(root)
    const graph = buildGraph(proj)
    const prodOut = join(root, '.gen-prod')
    generate(proj, graph, { outDir: prodOut, dev: false }, reactTarget)
    const prodPage = readFileSync(join(prodOut, 'pages/home.tsx'), 'utf8')
    expect(prodPage).toContain('__PART_ASSET_BASE__')
    expect(prodPage).toContain('/sha256-abc123')

    // 2. Verify dev codegen + theme.css in real Chromium browser.
    const session = await launchProjectInBrowser(
      root,
      `import { createRoot } from 'react-dom/client'
import './.gen/theme.css'
import { Page_home } from './.gen/pages/home.tsx'
createRoot(document.getElementById('root')!).render(<Page_home />)
`
    )

    try {
      const { page, errors } = session
      expect(await page.textContent('#logo-url')).toBe('/__part/assets/sha256-abc123')

      const darkBg = await page.evaluate(
        () => getComputedStyle(document.querySelector('#hero')!).backgroundColor
      )
      expect(darkBg).toBe('rgb(20, 24, 34)')

      // Switch theme attribute to light -> computed background updates to light token.
      await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'))
      const lightBg = await page.evaluate(
        () => getComputedStyle(document.querySelector('#hero')!).backgroundColor
      )
      expect(lightBg).toBe('rgb(248, 249, 252)')
      expect(errors).toEqual([])
    } finally {
      await session.close()
    }
  }, 45_000)
})
