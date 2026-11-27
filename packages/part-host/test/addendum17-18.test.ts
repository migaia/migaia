/**
 * Acceptance tests for the 25-kind code-derived metadata taxonomy and the platform/project
 * integration registry (exact lockfile versions, derived `package.json` closure,
 * disable-with-referrers check, upgrade offer diff, and all 4 integration check codes:
 * `UNDECLARED_DEPENDENCY`, `UNUSED_INTEGRATION`, `INTEGRATION_NOT_APPROVED`,
 * `INTEGRATION_VERSION_DRIFT`).
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  checkProjectIntegrations,
  computeIntegrationUpgradeOffer,
  DEFAULT_PLATFORM_INTEGRATIONS,
  deriveProjectPackageJson,
  findIntegrationReferrers,
  findMissingTaxonomyKinds,
  HostErrorCode,
  IntegrationStatus,
  METADATA_TAXONOMY,
  scanProject
} from '../src/index.ts'

/** Workspace root directory. */
const REPO_ROOT = resolve(import.meta.dirname, '../../..')

/** Temporary fixture directories removed after each test. */
const tempDirs: string[] = []

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** Writes a map of relative files inside a fresh temp directory and returns its root path. */
function makeFixture(files: Readonly<Record<string, string>>): string {
  const root = mkdtempSync(join(tmpdir(), 'part-host-add17-18-'))
  tempDirs.push(root)
  for (const [rel, content] of Object.entries(files)) {
    const abs = join(root, rel)
    mkdirSync(dirname(abs), { recursive: true })
    writeFileSync(abs, content, 'utf8')
  }
  return root
}

describe('25-kind code-derived metadata taxonomy', () => {
  it('covers all 25 metadata kinds and every DEFINE_OF factory with zero gaps', () => {
    expect(METADATA_TAXONOMY).toHaveLength(25)
    expect(findMissingTaxonomyKinds()).toEqual([])
    const groups = new Set(METADATA_TAXONOMY.map((e) => e.group))
    expect(groups.has('authored')).toBe(true)
    expect(groups.has('declarative')).toBe(true)
    expect(groups.has('project')).toBe(true)
    expect(groups.has('node-vocabulary')).toBe(true)
    expect(groups.has('plugin-capabilities')).toBe(true)
    expect(groups.has('delivery')).toBe(true)
  })
})

describe('Addendum 18: integration registry, derived package.json closure & 4 checks', () => {
  it('matches exact repository pnpm-lock.yaml versions for seeded integrations', () => {
    const lock = readFileSync(join(REPO_ROOT, 'pnpm-lock.yaml'), 'utf8')
    const checkPkgs = [
      'react',
      'vite',
      'tailwindcss',
      'echarts',
      'three',
      'gsap',
      'zustand',
      'jotai'
    ]
    for (const pkg of checkPkgs) {
      const entry = DEFAULT_PLATFORM_INTEGRATIONS.find((i) => pkg in i.packages)
      expect(entry).toBeDefined()
      const ver = entry?.packages[pkg]
      expect(ver).toBeTruthy()
      expect(lock.includes(`${pkg}@${ver}`)).toBe(true)
    }
  })

  it('derives Demo product-admin package.json solely from enabled plugins at exact registry versions', async () => {
    const project = await scanProject(join(REPO_ROOT, 'examples/product-admin'))
    const derived = deriveProjectPackageJson(project)
    expect(derived.dependencies.react).toBe('19.2.7')
    expect(derived.dependencies.echarts).toBe('6.1.0')
    expect(derived.dependencies.three).toBe('0.187.0')
    expect(derived.dependencies.zustand).toBe('5.0.15')
    expect(derived.devDependencies.vite).toBe('8.3.8')
    expect(derived.devDependencies.tailwindcss).toBe('4.3.5')
    // Zero caret ranges anywhere in derived package.json.
    for (const ver of [
      ...Object.values(derived.dependencies),
      ...Object.values(derived.devDependencies)
    ]) {
      expect(ver.startsWith('^')).toBe(false)
    }
  })

  it('fires UNDECLARED_DEPENDENCY, UNUSED_INTEGRATION, INTEGRATION_NOT_APPROVED, INTEGRATION_VERSION_DRIFT and computes upgrade offers', async () => {
    const root = makeFixture({
      'part.project.json': JSON.stringify({ org: 'acme', project: 'int-test' }),
      'part.config.ts': "export default { plugins: ['chart-echarts', 'motion'] }\n",
      'parts/chart-box/index.tsx': [
        "import { definePart } from '@migaia/part-host'",
        "import * as echarts from 'echarts'",
        "import lodash from 'lodash'",
        "export default definePart({ component: 'ChartBox', props: {}, events: [] })",
        'export function ChartBox() { return <div data-e={String(Boolean(echarts && lodash))} /> }'
      ].join('\n'),
      'pages/home.json': JSON.stringify({
        id: 'home',
        route: '/',
        root: { id: 'c1', part: 'chart-box' }
      })
    })
    const project = await scanProject(root)

    // Referrer lookup finds `part:chart-box` referencing `echarts` (blocking disable).
    const refs = findIntegrationReferrers(project, 'echarts')
    expect(refs).toContain('part:chart-box')

    // Registry with `gsap` blocked and `echarts` locked at older version triggers all 4 codes.
    const customRegistry = DEFAULT_PLATFORM_INTEGRATIONS.map((entry) =>
      entry.id === 'gsap' ? { ...entry, status: IntegrationStatus.blocked } : entry
    )
    const findings = checkProjectIntegrations(project, {
      registry: customRegistry,
      lockedVersions: { echarts: '6.0.0' }
    })
    const codes = new Set(findings.map((f) => f.code))
    expect(codes.has(HostErrorCode.UNDECLARED_DEPENDENCY)).toBe(true)
    expect(codes.has(HostErrorCode.UNUSED_INTEGRATION)).toBe(true)
    expect(codes.has(HostErrorCode.INTEGRATION_NOT_APPROVED)).toBe(true)
    expect(codes.has(HostErrorCode.INTEGRATION_VERSION_DRIFT)).toBe(true)

    // Upgrade offer shows exact package.json diff.
    const offer = computeIntegrationUpgradeOffer(project, 'echarts', { echarts: '6.2.0' })
    expect(offer).toBeDefined()
    expect(offer?.diffLines).toContain('- "echarts": "6.1.0"')
    expect(offer?.diffLines).toContain('+ "echarts": "6.2.0"')
  })
})
