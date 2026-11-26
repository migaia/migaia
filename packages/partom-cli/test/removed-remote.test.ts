import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { main } from '../src/cli.ts'

/** Workspace root directory. */
const REPO_ROOT = resolve(import.meta.dirname, '../../..')
/** Root of `@migaia/partom-cli`. */
const CLI_ROOT = resolve(import.meta.dirname, '..')

/** Recursively collects `.ts` and `.tsx` source files under `dir`. */
function collectTsFiles(dir: string): string[] {
  if (!existsSync(dir)) return []
  /** Collected file paths. */
  const out: string[] = []
  /** Pending directories to visit. */
  const stack = [dir]
  while (stack.length > 0) {
    const cur = stack.pop()
    if (cur === undefined) continue
    for (const entry of readdirSync(cur, { withFileTypes: true })) {
      const abs = join(cur, entry.name)
      if (entry.isDirectory()) stack.push(abs)
      else if (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) out.push(abs)
    }
  }
  return out
}

describe('Removed remote delivery and legacy blueprint artifacts', () => {
  it('has removed packages/part-plugin-remote and packages/part-plugin-workbench from the workspace', () => {
    expect(existsSync(join(REPO_ROOT, 'packages', 'part-plugin-remote'))).toBe(false)
    expect(existsSync(join(REPO_ROOT, 'packages', 'part-plugin-workbench'))).toBe(false)
  })

  it('rejects the retired `partom remote build` command', async () => {
    /** Exit code returned when invoking the removed remote build subcommand. */
    const code = await main(['remote', 'build', 'entry.ts'])
    expect(code).not.toBe(0)
  })

  it('contains zero retired remote-delivery or blueprint/snapshot references in owned packages', () => {
    /** Forbidden retired remote-delivery, blueprint, snapshot, and workbench symbols. */
    const forbidden = [
      'part-plugin-remote',
      'part-plugin-workbench',
      'remote:modules',
      'IPartSnapshot',
      'IPartLock',
      'IRemoteModuleRef',
      'IBlueprint',
      'remote build',
      'REMOTE_ENTRY_OUTSIDE'
    ]
    /** Package manifest text. */
    const pkgText = readFileSync(join(CLI_ROOT, 'package.json'), 'utf8')
    for (const token of forbidden) {
      expect(pkgText, `package.json must not reference ${token}`).not.toContain(token)
    }
    /** Source roots audited for zero retired references. */
    const auditedRoots = [
      join(CLI_ROOT, 'src'),
      join(REPO_ROOT, 'packages', 'part-contract', 'src'),
      join(REPO_ROOT, 'apps', 'part-catalog', 'src'),
      join(REPO_ROOT, 'packages', 'part-plugin-studio', 'src')
    ]
    for (const root of auditedRoots) {
      for (const file of collectTsFiles(root)) {
        /** Source file text. */
        const text = readFileSync(file, 'utf8')
        for (const token of forbidden) {
          expect(text, `${file} must not reference ${token}`).not.toContain(token)
        }
      }
    }
    /** Retired remote-modules fixture directory must contain no fixture files. */
    const remoteFixtureDir = join(CLI_ROOT, 'test', 'fixtures', 'remote-modules')
    if (existsSync(remoteFixtureDir)) {
      expect(readdirSync(remoteFixtureDir)).toEqual([])
    }
  })
})
