/** Acceptance tests for AST-level `rewriteConfig` preservation and non-literal rejection. */
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { HostErrorCode, rewriteConfig, scanProject } from '../src/index.ts'

/** Temporary directories created by this test file. */
const tempDirs: string[] = []

/** Creates a temp directory and registers it for cleanup. */
function makeTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

describe('rewriteConfig AST-safe unit config editing', () => {
  afterEach(() => {
    for (const dir of tempDirs.splice(0)) {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('updates store scope and persist while preserving surrounding material code byte-for-byte', async () => {
    const root = makeTempDir('part-config-rewrite-')
    writeFileSync(
      join(root, 'part.project.json'),
      JSON.stringify({ org: 'demo', project: 'rewrite' }),
      'utf8'
    )
    mkdirSync(join(root, 'stores'), { recursive: true })
    const storeFile = join(root, 'stores/session.ts')

    /** Material prefix that must survive config rewrite untouched byte-for-byte. */
    const materialPrefix = [
      "import { defineStore } from '@migaia/part-host'",
      '',
      '// Hand-formatted material block with intentional spacing',
      'export const initial = {',
      "  user:   'guest',",
      '  visits: 0',
      '}',
      '',
      'export function helperKeep(x: number): number {',
      '  return x * 2  // keep trailing comment',
      '}',
      ''
    ].join('\n')

    /** Material suffix that must survive config rewrite untouched byte-for-byte. */
    const materialSuffix = '\n// trailing file note\n'

    writeFileSync(
      storeFile,
      `${materialPrefix}export default defineStore({\n  initial: 'initial',\n  scope: 'app'\n})${materialSuffix}`,
      'utf8'
    )

    rewriteConfig(storeFile, {
      scope: 'page',
      persist: { storage: 'local', version: 1 }
    })

    const updated = readFileSync(storeFile, 'utf8')
    expect(updated.startsWith(materialPrefix)).toBe(true)
    expect(updated.endsWith(materialSuffix)).toBe(true)

    const project = await scanProject(root)
    const unit = project.units.get('store:session')
    expect(unit?.config.kind).toBe('store')
    if (unit?.config.kind === 'store') {
      expect(unit.config.scope).toBe('page')
      expect(unit.config.persist).toEqual({ storage: 'local', version: 1 })
    }
  })

  it('rejects non-literal defineStore config with CONFIG_NOT_LITERAL', () => {
    const root = makeTempDir('part-config-nonliteral-')
    const storeFile = join(root, 'store.ts')
    writeFileSync(
      storeFile,
      `import { defineStore } from '@migaia/part-host'
export const initial = { n: 0 }
const cfg = { initial: 'initial' as const }
export default defineStore(cfg)
`,
      'utf8'
    )

    let caught: unknown
    try {
      rewriteConfig(storeFile, { scope: 'page' })
    } catch (error) {
      caught = error
    }
    expect(caught).toBeInstanceOf(Error)
    expect((caught as { code?: string }).code).toBe(HostErrorCode.CONFIG_NOT_LITERAL)
  })
})
