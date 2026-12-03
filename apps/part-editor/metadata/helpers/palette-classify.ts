/** Pure part-origin classifier and Material Center URL builder for the palette. */
import { defineHelper } from '@migaia/part-host'
import type { IState, IUnit } from '../types.ts'
import type { IPaletteOrigin } from '../types-ext.ts'

/** Infers canonical 4-scope origin tier and source label for a scanned part unit. */
export function classifyPartOrigin(unit: IUnit): {
  readonly origin: IPaletteOrigin
  readonly source: string
} {
  const colonIdx = unit.id.indexOf(':')
  const prefix = colonIdx > 0 ? unit.id.slice(0, colonIdx) : ''
  if (unit.origin === 'plugin' || unit.path.startsWith('plugins/')) {
    return {
      origin: 'platform',
      source: unit.source ?? (prefix || unit.path.split('/')[1] || 'platform')
    }
  }
  if (
    unit.origin === 'library' ||
    unit.path.startsWith('..') ||
    Boolean(unit.config?.library) ||
    prefix.length > 0
  ) {
    const libSource =
      unit.source ??
      (typeof unit.config?.library === 'string' ? unit.config.library : prefix || 'library')
    const isTenantLib =
      unit.config?.libraryScope === 'tenant' ||
      libSource.startsWith('tenant:') ||
      unit.path.includes('/tenant-libs/')
    return { origin: isTenantLib ? 'tenant-library' : 'workspace-library', source: libSource }
  }
  return { origin: 'project', source: 'project' }
}

/** Builds a Console Material Center detail URL for a palette part at the given scope. */
export function buildMaterialUrl(
  state: IState | undefined,
  partId: string,
  origin: IPaletteOrigin
): string {
  const tenant = state?.tenant ?? 'demo'
  const workspace = state?.workspace ?? state?.project?.split('/')[0] ?? 'acme'
  const project = state?.project?.split('/')[1] ?? state?.project ?? 'project'
  const scope =
    origin === 'workspace-library'
      ? 'workspace'
      : origin === 'tenant-library'
        ? 'tenant'
        : origin === 'platform'
          ? 'platform'
          : 'project'
  return `/t/${encodeURIComponent(tenant)}/w/${encodeURIComponent(workspace)}/p/${encodeURIComponent(project)}/materials?address=${encodeURIComponent(`part:${partId}`)}&scope=${scope}`
}

export default defineHelper({})
