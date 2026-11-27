/**
 * Palette projection: splits scanned parts into droppable canvas parts grouped by all 4 canonical
 * scopes (`Project`, `Workspace Libraries`, `Tenant Libraries`, `Platform`) with direct Material
 * Center detail links, plus custom cell parts.
 */
import { defineDerive } from '@migaia/part-host'
import { studioMessages } from '../messages/studio.ts'
import type { IPaletteItem, IState, IUnit } from '../types.ts'
import type { IPaletteGroup, IPaletteOrigin } from '../types-ext.ts'

/** Infers canonical 4-scope origin tier and source label for a scanned part unit. */
function classifyPartOrigin(unit: IUnit): {
  readonly origin: IPaletteOrigin
  readonly source: string
} {
  /** Prefix before `:` in qualified unit ids, if any. */
  const colonIdx = unit.id.indexOf(':')
  /** Namespace prefix derived from `unit.id`. */
  const prefix = colonIdx > 0 ? unit.id.slice(0, colonIdx) : ''
  if (unit.origin === 'plugin' || unit.path.startsWith('plugins/')) {
    /** Platform plugin namespace source name. */
    const pluginSource = unit.source ?? (prefix || unit.path.split('/')[1] || 'platform')
    return { origin: 'platform', source: pluginSource }
  }
  if (
    unit.origin === 'library' ||
    unit.path.startsWith('..') ||
    Boolean(unit.config?.library) ||
    prefix.length > 0
  ) {
    /** Library namespace source name. */
    const libSource =
      unit.source ??
      (typeof unit.config?.library === 'string' ? unit.config.library : prefix || 'library')
    /** Tenant-scoped libraries declare `libraryScope: 'tenant'` or originate from a tenant path. */
    const isTenantLib =
      unit.config?.libraryScope === 'tenant' ||
      libSource.startsWith('tenant:') ||
      unit.path.includes('/tenant-libs/')
    return { origin: isTenantLib ? 'tenant-library' : 'workspace-library', source: libSource }
  }
  return { origin: 'project', source: 'project' }
}

/** Builds a Console Material Center detail URL for a palette part at the given scope. */
function buildMaterialUrl(state: IState | undefined, partId: string, origin: IPaletteOrigin): string {
  const tenant = state?.tenant ?? 'demo'
  const workspace = state?.workspace ?? state?.project?.split('/')[0] ?? 'acme'
  const project = state?.project?.split('/')[1] ?? state?.project ?? 'project'
  const scopeParam =
    origin === 'workspace-library'
      ? 'workspace'
      : origin === 'tenant-library'
        ? 'tenant'
        : origin === 'platform'
          ? 'platform'
          : 'project'
  return `/t/${encodeURIComponent(tenant)}/w/${encodeURIComponent(workspace)}/p/${encodeURIComponent(project)}/materials?address=${encodeURIComponent(`part:${partId}`)}&scope=${scopeParam}`
}

/** Appends a palette item to an insertion-ordered source bucket map in O(1). */
function pushSourceBucket(
  buckets: Map<string, IPaletteItem[]>,
  source: string,
  item: IPaletteItem
): void {
  let list = buckets.get(source)
  if (list === undefined) {
    list = []
    buckets.set(source, list)
  }
  list.push(item)
}

/** Converts insertion-ordered source buckets into titled `IPaletteGroup[]` arrays in O(G). */
function toGroups(
  origin: IPaletteOrigin,
  buckets: ReadonlyMap<string, readonly IPaletteItem[]>,
  prefixLabel: string
): IPaletteGroup[] {
  const out: IPaletteGroup[] = []
  for (const [source, items] of buckets) {
    const title = origin === 'project' ? prefixLabel : `${prefixLabel} (${source})`
    out.push({ key: `${origin}:${source}`, origin, source, title, items })
  }
  return out
}

/**
 * Projects droppable parts grouped by all 4 scopes (this project, workspace library, tenant
 * library, platform) with Material Center detail links, plus cell parts.
 */
export function computePalette(stores: {
  readonly project: { readonly state: IState | undefined }
  readonly ui?: { readonly locale?: 'en' | 'zh' }
}) {
  const state = stores.project.state
  const units = state?.units ?? []
  const droppable: IPaletteItem[] = []
  const cells: IPaletteItem[] = []
  const projectBuckets = new Map<string, IPaletteItem[]>()
  const workspaceLibBuckets = new Map<string, IPaletteItem[]>()
  const tenantLibBuckets = new Map<string, IPaletteItem[]>()
  const platformBuckets = new Map<string, IPaletteItem[]>()

  for (const u of units) {
    if (u.kind !== 'part') continue
    if (u.config?.role === 'cell') {
      cells.push({ id: u.id, isCell: true, badge: 'cell' })
      continue
    }
    const badge = u.config?.layout === 'free' ? 'free' : u.config?.container ? 'box' : ''
    const { origin, source } = classifyPartOrigin(u)
    const materialUrl = buildMaterialUrl(state, u.id, origin)
    const item: IPaletteItem = { id: u.id, isCell: false, badge, materialUrl }
    droppable.push(item)
    if (origin === 'project') pushSourceBucket(projectBuckets, source, item)
    else if (origin === 'workspace-library') pushSourceBucket(workspaceLibBuckets, source, item)
    else if (origin === 'tenant-library') pushSourceBucket(tenantLibBuckets, source, item)
    else pushSourceBucket(platformBuckets, source, item)
  }

  const catalog = studioMessages[stores.ui?.locale ?? 'en'] ?? studioMessages.en
  const projectGroups = toGroups('project', projectBuckets, catalog.paletteProject)
  const workspaceLibraryGroups = toGroups(
    'workspace-library',
    workspaceLibBuckets,
    catalog.paletteWorkspaceLibraries
  )
  const tenantLibraryGroups = toGroups(
    'tenant-library',
    tenantLibBuckets,
    catalog.paletteTenantLibraries
  )
  const platformGroups = toGroups('platform', platformBuckets, catalog.palettePlatform)

  return {
    droppable,
    cells,
    hasCells: cells.length > 0,
    projectGroups,
    workspaceLibraryGroups,
    tenantLibraryGroups,
    platformGroups,
    libraryGroups: [...workspaceLibraryGroups, ...tenantLibraryGroups],
    pluginGroups: platformGroups
  }
}

export default defineDerive({
  reads: ['project.state', 'ui.locale'],
  compute: 'computePalette'
})
