/**
 * The dev state reports the project's request controller: the `http` Feature named in
 * `part.config.ts` and every implementation the project can switch to (the built-in `fetch` and
 * `xhr`, then those plugins register), so the editor can offer the choice.
 */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { projectHttpState, scanProject } from '../src/index.ts'

/** Temporary project roots removed after each test. */
const roots: string[] = []

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

/** Project whose config names `http`, or none when undefined. */
function project(http: string | undefined): string {
  /** Project root. */
  const root = mkdtempSync(join(tmpdir(), 'project-http-state-'))
  roots.push(root)
  writeFileSync(join(root, 'part.project.json'), JSON.stringify({ org: 'acme', project: 'shop' }))
  writeFileSync(
    join(root, 'part.config.ts'),
    `import { defineProjectConfig } from '@migaia/part-host'
export default defineProjectConfig({ plugins: []${http === undefined ? '' : `, http: '${http}'`} })
`
  )
  return root
}

describe('project request controller state', () => {
  it('reports the named controller and the registered ones', async () => {
    expect(projectHttpState(await scanProject(project('xhr')))).toEqual({
      http: 'xhr',
      httpFeatures: ['fetch', 'xhr']
    })
  })

  it('leaves the controller out when the config names none', async () => {
    expect(projectHttpState(await scanProject(project(undefined)))).toEqual({
      httpFeatures: ['fetch', 'xhr']
    })
  })
})
