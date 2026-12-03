/**
 * Unit tests for real library artifact compilation (`part-library-v1`) and cached sandbox
 * dependency preparation (no monorepo `node_modules` symlinks).
 */
import { existsSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { buildLibraryArtifact } from '../src/build/library-build.ts'
import { prepareSandboxDependencies } from '../src/build/sandbox-deps.ts'

/** Repo root resolved from this test file. */
const REPO_ROOT = resolve(import.meta.dirname, '../../..')

/** Temp dirs removed after each test. */
const temps: string[] = []

afterEach(() => {
  for (const dir of temps.splice(0)) {
    rmSync(dir, { recursive: true, force: true })
  }
})

describe('buildLibraryArtifact (part-library-v1)', () => {
  it('compiles examples/ui-lib units into versioned ESM modules and library-manifest.json', async () => {
    const uiLibDir = join(REPO_ROOT, 'examples/ui-lib')
    const artifact = await buildLibraryArtifact(uiLibDir, 7)

    expect(artifact.kind).toBe('part-library-v1')
    expect(artifact.rev).toBe(7)
    expect(artifact.name.length).toBeGreaterThan(0)
    expect(artifact.version.length).toBeGreaterThan(0)
    expect(artifact.units.length).toBeGreaterThanOrEqual(2)
    expect(artifact.units.map((u) => u.id)).toEqual(
      expect.arrayContaining(['price-tag', 'stock-pill'])
    )

    const paths = artifact.files.map((f) => f.path)
    expect(paths).toContain('library-manifest.json')
    expect(paths).toContain('dist/parts/price-tag/index.js')
    expect(paths).toContain('dist/parts/stock-pill/index.js')
    expect(paths).not.toContain('index.html')

    const compiledPriceTag = artifact.files.find((f) => f.path === 'dist/parts/price-tag/index.js')
    const js = Buffer.from(compiledPriceTag?.bytesBase64 ?? '', 'base64').toString('utf8')
    expect(js).not.toContain('Library Build rev=')
    expect(js).toContain('export')
  })
})

describe('prepareSandboxDependencies', () => {
  it('installs declared project deps into a sandbox cache and hits cache on repeat builds', () => {
    const cacheDir = mkdtempSync(join(tmpdir(), 'part-sandbox-cache-test-'))
    const projA = mkdtempSync(join(tmpdir(), 'part-sandbox-proj-a-'))
    const projB = mkdtempSync(join(tmpdir(), 'part-sandbox-proj-b-'))
    temps.push(cacheDir, projA, projB)

    const pkgJson = JSON.stringify({
      name: '@acme/sandbox-test',
      version: '0.1.0',
      dependencies: {
        '@migaia/part-host': '0.0.1'
      }
    })
    writeFileSync(join(projA, 'package.json'), pkgJson)
    writeFileSync(join(projB, 'package.json'), pkgJson)

    const prevCache = process.env.PART_BUILD_DEPS_CACHE_DIR
    process.env.PART_BUILD_DEPS_CACHE_DIR = cacheDir
    try {
      const first = prepareSandboxDependencies(projA)
      expect(first.cacheHit).toBe(false)
      expect(first.packageCount).toBe(1)
      expect(existsSync(join(projA, 'node_modules/@migaia/part-host/package.json'))).toBe(true)
      const resolvedNm = realpathSync(join(projA, 'node_modules'))
      expect(resolvedNm).toContain(realpathSync(cacheDir))
      expect(resolvedNm).not.toContain('product-admin')
      expect(resolvedNm).not.toContain('part-editor')
      first.cleanup()

      const second = prepareSandboxDependencies(projB)
      expect(second.cacheHit).toBe(true)
      expect(second.depsHash).toBe(first.depsHash)
      expect(existsSync(join(projB, 'node_modules/@migaia/part-host/package.json'))).toBe(true)
      second.cleanup()
    } finally {
      if (prevCache === undefined) delete process.env.PART_BUILD_DEPS_CACHE_DIR
      else process.env.PART_BUILD_DEPS_CACHE_DIR = prevCache
    }
  })
})
