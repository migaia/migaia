/**
 * A unit file outside the project and outside any workspace (a plugin package next to a hosted
 * project's temp copy) is named by its package, never by a `../` path that climbs out of the
 * project and spells the server's directory layout to hosted agents.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { toRepoRelativePath } from '../src/loc.ts'

/** Temp directories made by a test, removed after it. */
const made: string[] = []

afterEach(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** Fresh temp directory removed after the test. */
function tempDir(prefix: string): string {
  /** Directory made. */
  const dir = mkdtempSync(join(tmpdir(), prefix))
  made.push(dir)
  return dir
}

describe('paths of files outside the project', () => {
  it('name a plugin file by its package and its path inside the package', () => {
    /** Hosted project copy. */
    const project = tempDir('loc-project-')
    /** Plugin package outside the project. */
    const pkg = tempDir('loc-plugin-')
    writeFileSync(join(pkg, 'package.json'), JSON.stringify({ name: '@acme/parts' }))
    mkdirSync(join(pkg, 'src', 'parts', 'stack'), { recursive: true })
    /** Part source of the plugin. */
    const file = join(pkg, 'src', 'parts', 'stack', 'index.tsx')
    writeFileSync(file, 'export {}\n')
    expect(toRepoRelativePath(file, project)).toBe('@acme/parts/src/parts/stack/index.tsx')
  })

  it('keep a project file relative to the project', () => {
    /** Hosted project copy. */
    const project = tempDir('loc-project-')
    mkdirSync(join(project, 'pages'))
    expect(toRepoRelativePath(join(project, 'pages', 'home.json'), project)).toBe('pages/home.json')
  })
})
