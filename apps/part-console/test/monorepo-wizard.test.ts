/**
 * The new-project wizard follows the workspace it is opened in. In a monorepo workspace the project
 * is a package: its name carries the workspace's scope, the wizard asks only for basic info, preset
 * and style (the root owns the toolchain, registries, git settings and repository), and the
 * scaffold request sends no root-owned setting. Outside a monorepo the project is its own app,
 * named by its id unless it names its own scope.
 */
import { describe, expect, it } from 'vitest'
import { computeNewProjectDraft } from '../metadata/derives/new-project-draft.ts'
import { computeWorkspaceWizardView } from '../metadata/derives/workspace-wizard-view.ts'
import { scaffoldPayload } from '../metadata/helpers/scaffold-payload.ts'

/** Catalog of workspace `storefront`, a monorepo with scope `acme` when `monorepo` is set. */
function catalogOf(monorepo: boolean) {
  return {
    currentPath: '/t/org1/w/storefront',
    workspaces: [
      {
        id: 'storefront',
        title: 'Storefront',
        ...(monorepo ? { monorepo: { scope: 'acme', packageManager: 'bun' } } : {})
      }
    ]
  }
}

/** Stores of an English session with the wizard on `step`. */
function storesOf(monorepo: boolean, step = 1) {
  return {
    session: { activeTenant: 'org1', locale: 'en' },
    ui: { createProjStep: step },
    catalog: catalogOf(monorepo)
  }
}

/** Package name in the draft's manifest preview. */
function previewName(monorepo: boolean, params: Record<string, unknown>): string | undefined {
  return /"name": "([^"]+)"/.exec(
    computeNewProjectDraft(storesOf(monorepo), params).derivedManifestPreview
  )?.[1]
}

describe('new project in a monorepo workspace', () => {
  it('is named by the workspace scope, whatever scope the form holds', () => {
    expect(previewName(true, { id: 'orders', scope: 'other' })).toBe('@acme/orders')
    /** Draft. */
    const draft = computeNewProjectDraft(storesOf(true), { id: 'orders' })
    expect(draft.inMonorepo).toBe(true)
    expect(draft.packageName).toBe('@acme/orders')
  })

  it('asks for basic info, preset and style only, and creates on the style step', () => {
    /** Wizard view on step 3. */
    const view = computeWorkspaceWizardView(storesOf(true, 3))
    expect(view.steps.map((step) => step.value)).toEqual([1, 2, 3])
    expect(view.styleStep).toBe(3)
    expect(view.isLastStep).toBe(true)
    expect(view.isToolchainStep).toBe(false)
  })

  it('sends no setting the monorepo root owns', () => {
    /** Payload of a fully filled form. */
    const payload = scaffoldPayload(
      {
        newProjectPreset: 'admin',
        newProjectScope: 'other',
        newProjectPackageManager: 'pnpm',
        newProjectRepoUrl: 'https://git.example/x.git',
        newProjectCustomScript: 'seed=node seed.ts'
      },
      {
        newProjectKind: 'app',
        wizardAliases: [{ key: 'r1', pattern: '@/*', target: './*' }],
        wizardRegistries: [{ key: 'r2', scope: '', url: 'https://npm.example', tokenEnv: '' }],
        wizardGitConfig: [{ key: 'r3', name: 'core.autocrlf', value: 'false' }]
      },
      true
    )
    for (const owned of [
      'packageScope',
      'packageManager',
      'lint',
      'format',
      'formatter',
      'typeChecker',
      'pathAliases',
      'registries',
      'gitConfig',
      'repository'
    ])
      expect(payload, owned).not.toHaveProperty(owned)
    expect(payload.presetId).toBe('admin')
    expect(payload.customScripts).toEqual({ seed: 'node seed.ts' })
  })
})

describe('new project outside a monorepo', () => {
  it('is named by its id, or by the scope it names', () => {
    expect(previewName(false, { id: 'orders', scope: '' })).toBe('orders')
    expect(previewName(false, { id: 'orders', scope: '@brand' })).toBe('@brand/orders')
    expect(computeNewProjectDraft(storesOf(false), {}).inMonorepo).toBe(false)
  })

  it('keeps all five steps and its own toolchain', () => {
    /** Wizard view on step 3. */
    const view = computeWorkspaceWizardView(storesOf(false, 3))
    expect(view.steps.map((step) => step.value)).toEqual([1, 2, 3, 4, 5])
    expect(view.styleStep).toBe(4)
    expect(view.isToolchainStep).toBe(true)
    expect(view.isLastStep).toBe(false)
    /** Payload with a scope and a package manager. */
    const payload = scaffoldPayload(
      { newProjectScope: '@brand', newProjectPackageManager: 'pnpm' },
      { newProjectKind: 'app' },
      false
    )
    expect(payload.packageScope).toBe('brand')
    expect(payload.packageManager).toBe('pnpm')
  })
})
