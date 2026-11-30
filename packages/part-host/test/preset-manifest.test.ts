import { describe, expect, it } from 'vitest'
import {
  deriveProjectPackageManifest,
  deriveThemeCssEntries,
  HostErrorCode,
  type IRiskOverrideRule
} from '../src/index.ts'

describe('Preset theme CSS entry derivation (TC-3T-02)', () => {
  it('generates standalone token.css and imports it inside root.css or main.css', () => {
    /** Derived CSS files for a hybrid theme strategy targeting `main.css`. */
    const files = deriveThemeCssEntries({
      strategy: {
        mode: 'hybrid',
        entryCss: 'main.css',
        tokenCss: 'token.css',
        importTokensInEntry: true,
        tailwind: true,
        styleHooksPackage: '@migaia/style-hooks'
      },
      tokens: {
        '--bg': 'oklch(0.20 0.02 262)',
        '--text': 'oklch(0.98 0.005 85)'
      }
    })

    expect(files['token.css']).toContain('--bg: oklch(0.20 0.02 262);')
    expect(files['token.css']).toContain('--text: oklch(0.98 0.005 85);')
    expect(files['main.css']).toContain("@import './token.css';")
    expect(files['main.css']).toContain("@import 'tailwindcss';")
  })

  it('rejects non-whitelisted or path-traversing entryCss names with INVALID_THEME_ENTRY_CSS', () => {
    /** Captured coded error for invalid entry CSS filename. */
    let caught: unknown
    try {
      deriveThemeCssEntries({
        strategy: {
          mode: 'global-style',
          entryCss: '../evil.css' as 'root.css',
          tokenCss: 'token.css',
          importTokensInEntry: true
        },
        tokens: {}
      })
    } catch (err) {
      caught = err
    }
    expect((caught as { readonly code?: string })?.code).toBe(HostErrorCode.INVALID_THEME_ENTRY_CSS)
  })
})

describe('Preset package.json manifest & risk overrides derivation (TC-3T-03)', () => {
  it('derives dependencies, devDependencies, peerDependencies, scripts, repo, private, sideEffects, and locked overrides', () => {
    /** Org-level locked security override rule. */
    const orgOverrides: readonly IRiskOverrideRule[] = [
      {
        pkg: 'esbuild',
        range: '>=0.25.0',
        reason: 'CVE-2025-XXXX dev server mitigation',
        source: 'org',
        locked: true
      }
    ]
    /** Workspace-level override rule. */
    const wsOverrides: readonly IRiskOverrideRule[] = [
      {
        pkg: 'undici',
        range: '>=7.2.0',
        reason: 'Workspace HTTP hardening',
        source: 'workspace',
        locked: false
      }
    ]

    /** Derived library manifest from preset + org/workspace policies + project customizations. */
    const manifest = deriveProjectPackageManifest({
      packageName: '@acme/ui-kit',
      projectKind: 'library',
      presetId: 'nova-zinc',
      plugins: ['@migaia/part-plugin-shadcn', '@migaia/part-plugin-graphics'],
      themeStrategy: {
        mode: 'hybrid',
        entryCss: 'root.css',
        tokenCss: 'token.css',
        importTokensInEntry: true,
        styleHooksPackage: '@migaia/style-hooks'
      },
      repository: {
        type: 'git',
        url: 'https://github.com/acme/ui-kit.git',
        directory: 'packages/ui-kit'
      },
      license: 'MIT',
      customScripts: {
        'gen:icons': 'bun scripts/gen-icons.ts',
        build: 'tsdown src/index.ts --dts'
      },
      orgOverrides,
      workspaceOverrides: wsOverrides,
      projectOverrides: [
        {
          pkg: 'lodash-es',
          range: '>=4.17.21',
          reason: 'Pin safe version',
          source: 'project',
          locked: false
        }
      ]
    })

    expect(manifest.name).toBe('@acme/ui-kit')
    expect(manifest.type).toBe('module')
    expect(manifest.private).toBe(false)
    expect(manifest.sideEffects).toEqual(['**/*.css'])
    expect(manifest.repository?.url).toBe('https://github.com/acme/ui-kit.git')
    expect(manifest.license).toBe('MIT')
    expect(manifest.exports).toBeDefined()
    expect(manifest.dependencies['@migaia/part-runtime']).toBeDefined()
    expect(manifest.dependencies.react).toBeUndefined()
    expect(manifest.peerDependencies?.react).toBeDefined()
    expect(manifest.peerDependencies?.react?.startsWith('^')).toBe(false)
    expect(manifest.devDependencies.vite).toBeDefined()
    expect(manifest.devDependencies.tailwindcss).toBeDefined()
    expect(manifest.scripts.dev).toBeDefined()
    expect(manifest.scripts['gen:icons']).toBe('bun scripts/gen-icons.ts')
    expect(manifest.scripts.build).toBe('tsdown src/index.ts --dts')
    expect(manifest.customScriptKeys).toContain('gen:icons')
    expect(manifest.customScriptKeys).toContain('build')
    expect(manifest.overrides.esbuild).toBe('>=0.25.0')
    expect(manifest.overrides.undici).toBe('>=7.2.0')
    expect(manifest.overrides['lodash-es']).toBe('>=4.17.21')
    expect(manifest.overrideProvenance.find((r) => r.pkg === 'esbuild')?.locked).toBe(true)
  })

  it('rejects project overrides that attempt to replace a locked Org/Workspace risk override', () => {
    /** Captured coded error when overriding a locked risk rule. */
    let caught: unknown
    try {
      deriveProjectPackageManifest({
        packageName: '@acme/orders-app',
        projectKind: 'app',
        presetId: 'nova-zinc',
        plugins: [],
        orgOverrides: [
          {
            pkg: 'esbuild',
            range: '>=0.25.0',
            reason: 'Org security floor',
            source: 'org',
            locked: true
          }
        ],
        projectOverrides: [
          {
            pkg: 'esbuild',
            range: '0.19.0',
            reason: 'Downgrade attempt',
            source: 'project',
            locked: false
          }
        ]
      })
    } catch (err) {
      caught = err
    }
    expect((caught as { readonly code?: string })?.code).toBe(HostErrorCode.PRESET_OVERRIDE_LOCKED)
  })
})
