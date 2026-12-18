/**
 * "Create library project" on the materials page opens the workspace's new-project wizard at its
 * first step, with the project kind already set to library.
 */
import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import { runOpenLibraryWizard } from '../metadata/effects/open-library-wizard.ts'

/** Addresses the effect opened. */
const opened = vi.hoisted(() => [] as string[])

vi.mock('../metadata/helpers/nav.ts', async (load) => ({
  ...(await load<object>()),
  navigateTo: (path: string) => opened.push(path)
}))

/** Store handle over a plain record. */
function store(state: Record<string, unknown>) {
  return {
    get: () => state,
    setField: (key: string, value: unknown) => {
      state[key] = value
    }
  }
}

describe('create library project', () => {
  it('opens the new-project wizard of the workspace with the library kind', async () => {
    /** UI state; it outlives the page change, unlike the page-scoped form store. */
    const ui: Record<string, unknown> = { newProjectKind: 'app' }
    await runOpenLibraryWizard({
      stores: {
        session: store({ activeTenant: 'acme', activeWorkspace: 'shop' }),
        ui: store(ui)
      }
    })
    expect(ui.newProjectKind).toBe('library')
    expect(opened.at(-1)).toBe('/t/acme/w/shop/new')
  })

  it('is what the materials page button runs', () => {
    /** Page text. */
    const page = readFileSync(
      new URL('../metadata/pages/materials-delivery.json', import.meta.url),
      'utf8'
    )
    expect(page).toContain('"effect": "open-library-wizard"')
    expect(page).not.toContain('createLibOpen')
  })

  it('starts the plain new-project buttons as apps and binds the kind picker to the UI store', () => {
    /** Workspace page text. */
    const page = readFileSync(new URL('../metadata/pages/workspace.json', import.meta.url), 'utf8')
    /** Steps that open the wizard. */
    const opens =
      page.match(
        /"effect": "navigate",\s*"args": \{\s*"path": \{\s*"derive": "shell-view",\s*"select": "newProjectPath"/g
      ) ?? []
    /** Steps that reset the kind to app. */
    const resets = page.match(/"select": "newProjectKind"\s*\},\s*"value": "app"/g) ?? []
    expect(opens.length).toBeGreaterThan(0)
    expect(resets.length).toBe(opens.length)
    expect(page).not.toMatch(/"store": "forms",\s*"select": "newProjectKind"/)
  })
})
