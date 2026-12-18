/** What an organization or workspace shares with its projects: presets, materials and rules. */
import { defineResource } from '@migaia/part-host'
import { listInTenant, unwrapArrayField } from '../helpers/request-list.ts'
import { placeOf, placePath, routeCoords, type IPlaceParams } from '../helpers/request-place.ts'
import { postCommand, readJson } from '../helpers/request-send.ts'
import { presetScopePath } from '../helpers/scope-paths.ts'

/**
 * Lists versioned presets visible in the open scope: inside a workspace its own presets with the
 * organization's and platform's, else the organization's and platform's.
 */
export async function fetchPresets(params?: IPlaceParams): Promise<readonly unknown[]> {
  const { tenant } = placeOf(params)
  if (tenant === '') return []
  /** Path of the scope; an empty workspace asks for the organization's presets. */
  const scope = presetScopePath(tenant, params?.workspace ?? routeCoords().workspace)
  return unwrapArrayField(await postCommand(`${scope}/preset.list`, {}), 'presets')
}

/** Lists the plugins a preset may enable, grouped by purpose (`preset.plugins`). */
export async function fetchPresetPlugins(params?: IPlaceParams): Promise<readonly unknown[]> {
  const { tenant } = placeOf(params)
  if (tenant === '') return []
  return unwrapArrayField(
    await postCommand(`${placePath(tenant)}/cmd/preset.plugins`, {}),
    'groups'
  )
}

/** Reads the plugins and release checks a policy may name (`policy.options`); null when refused. */
export async function fetchPolicyOptions(params?: IPlaceParams): Promise<unknown> {
  const { tenant } = placeOf(params)
  if (tenant === '') return null
  /** Command answer. */
  const res = (await postCommand(`${placePath(tenant)}/cmd/policy.options`, {})) as
    | { readonly output?: unknown }
    | undefined
  return res?.output ?? null
}

/** Lists the shared assets of every level (`governance.list`). */
export function fetchGovernanceAssets(params?: IPlaceParams): Promise<readonly unknown[]> {
  return listInTenant(params, 'governance.list')
}

/** Reads what the organization shares at a glance (`governance.orgSummary`); null when refused. */
export async function fetchOrgSummary(params?: IPlaceParams): Promise<unknown> {
  const { tenant } = placeOf(params)
  if (tenant === '') return null
  /** Command answer. */
  const res = (await postCommand(`${placePath(tenant)}/cmd/governance.orgSummary`, {})) as
    | { readonly ok?: boolean; readonly output?: unknown }
    | undefined
  if (res?.ok === false) return null
  return res?.output ?? res ?? null
}

/** Lists materials and shared libraries grouped by scope (`material.list`). */
export async function fetchMaterials(params?: IPlaceParams): Promise<readonly unknown[]> {
  const { tenant, workspace, project } = placeOf(params)
  if (tenant === '' || workspace === '') return []
  return unwrapArrayField(
    await postCommand(
      `${placePath(tenant, workspace)}/cmd/material.list`,
      project === '' ? {} : { project }
    ),
    'items'
  )
}

/**
 * Reads the root files of the open workspace when it is a monorepo root, rendered by the service
 * from the workspace settings; empty for a plain workspace.
 */
export async function fetchMonorepoFiles(params?: IPlaceParams): Promise<readonly unknown[]> {
  const { tenant, workspace } = placeOf(params)
  if (tenant === '' || workspace === '') return []
  return unwrapArrayField(
    await readJson(`${placePath(tenant, workspace)}/monorepo`).catch(() => undefined),
    'files'
  )
}

/** Reads the integrations the platform offers. */
export function fetchPlatformIntegrations(): Promise<unknown> {
  return readJson('/api/platform/integrations')
}

export default defineResource({
  operations: {
    presets: 'fetchPresets',
    presetPlugins: 'fetchPresetPlugins',
    policyOptions: 'fetchPolicyOptions',
    governance: 'fetchGovernanceAssets',
    materials: 'fetchMaterials',
    monorepoFiles: 'fetchMonorepoFiles'
  },
  io: {
    presets: { input: 'catalog-scope-query', output: 'catalog-list-result' },
    presetPlugins: { input: 'catalog-scope-query', output: 'catalog-list-result' },
    policyOptions: { input: 'catalog-scope-query', output: 'catalog-mutation-result' },
    governance: { input: 'catalog-scope-query', output: 'catalog-list-result' },
    materials: { input: 'catalog-scope-query', output: 'catalog-list-result' },
    monorepoFiles: { input: 'catalog-scope-query', output: 'catalog-list-result' }
  },
  reads: ['presets', 'presetPlugins', 'policyOptions', 'governance', 'materials', 'monorepoFiles'],
  tags: {
    presets: ['service-data'],
    materials: ['service-data']
  }
})
