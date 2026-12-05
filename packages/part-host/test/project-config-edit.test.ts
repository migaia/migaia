/**
 * The editor changes project settings, such as the router engine, through the `set-project-config`
 * edit command: the named keys of `part.config.ts` change and every other key stays. The dev state
 * reports the active router engine and the engines the project's plugins register, so the editor
 * can offer the choice.
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { executeEditCommand, projectRouterState, scanProject } from '../src/index.ts'

/** Temporary project roots removed after each test. */
const roots: string[] = []

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

/** Project config with a router, an HTTP feature and nested plugin options. */
const CONFIG = `import { defineProjectConfig } from '@migaia/part-host'

export default defineProjectConfig({
  plugins: [],
  router: 'react-router',
  http: 'xhr',
  pluginOptions: { shell: { errorVariant: 'banner' } }
})
`

/** Temporary project with `part.config.ts` and one page. */
function seedProject(): string {
  const root = mkdtempSync(join(tmpdir(), 'part-host-project-config-'))
  roots.push(root)
  writeFileSync(join(root, 'part.project.json'), JSON.stringify({ org: 'acme', project: 'shop' }))
  writeFileSync(join(root, 'part.config.ts'), CONFIG)
  mkdirSync(join(root, 'pages'))
  writeFileSync(
    join(root, 'pages', 'home.json'),
    JSON.stringify({ id: 'home', route: '/', root: { id: 'home-root', part: 'box' } })
  )
  return root
}

describe('project config edits', () => {
  it('changes the router engine and keeps every other project setting', async () => {
    const root = seedProject()
    const result = executeEditCommand(root, 'set-project-config', {
      config: { router: 'tanstack' }
    })
    expect(result.files).toEqual([join(root, 'part.config.ts')])
    /** Rewritten config source. */
    const source = readFileSync(join(root, 'part.config.ts'), 'utf8')
    expect(source).toContain("router: 'tanstack'")
    expect(source).toContain("errorVariant: 'banner'")
    expect(source).toContain("http: 'xhr'")
    /** Project scanned after the edit. */
    const project = await scanProject(root)
    expect(project.config.router).toBe('tanstack')
    expect(project.config.http).toBe('xhr')
    expect(project.config.pluginOptions).toEqual({ shell: { errorVariant: 'banner' } })
  })

  it('refuses a payload without a config object', () => {
    const root = seedProject()
    expect(() => executeEditCommand(root, 'set-project-config', { config: 'tanstack' })).toThrow(
      expect.objectContaining({ code: 'EDIT_INVALID_COMMAND' })
    )
    expect(readFileSync(join(root, 'part.config.ts'), 'utf8')).toBe(CONFIG)
  })

  it('reports the active router engine and the registered engines', async () => {
    const root = seedProject()
    /** State of a project whose plugins register no router engine. */
    const state = projectRouterState(await scanProject(root))
    expect(state).toEqual({ router: 'react-router', routers: [] })
  })
})
