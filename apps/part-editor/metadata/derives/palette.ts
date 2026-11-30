/**
 * Palette projection: filters console-internal parts, enriches items with `editor` metadata
 * (label, category, description, key props, examples), and groups parts by 4 scopes and readable
 * categories with Material Center detail links.
 */
import { defineDerive, resolvePartDisplayInfo } from '@migaia/part-host'
import { studioMessages } from '../messages/studio.ts'
import type { IPaletteItem, IState, IUnit } from '../types.ts'
import type { IPaletteGroup, IPaletteOrigin } from '../types-ext.ts'

/** Message catalog keys for platform palette category headings. */
type ICategoryMsgKey =
  | 'catLayout'
  | 'catForm'
  | 'catDisplay'
  | 'catNav'
  | 'catOverlay'
  | 'catFeedback'
  | 'catChart'
  | 'catMotion'
  | 'catOther'

/** Maps raw category ids to `studioMessages` keys. */
const CATEGORY_KEYS: Readonly<Record<string, ICategoryMsgKey>> = {
  layout: 'catLayout',
  form: 'catForm',
  input: 'catForm',
  display: 'catDisplay',
  data: 'catDisplay',
  navigation: 'catNav',
  overlay: 'catOverlay',
  disclosure: 'catOverlay',
  feedback: 'catFeedback',
  chart: 'catChart',
  graphics: 'catChart',
  motion: 'catMotion',
  other: 'catOther'
}

/** Infers canonical 4-scope origin tier and source label for a scanned part unit. */
function classifyPartOrigin(unit: IUnit): { readonly origin: IPaletteOrigin; readonly source: string } {
  const colonIdx = unit.id.indexOf(':')
  const prefix = colonIdx > 0 ? unit.id.slice(0, colonIdx) : ''
  if (unit.origin === 'plugin' || unit.path.startsWith('plugins/')) {
    return { origin: 'platform', source: unit.source ?? (prefix || unit.path.split('/')[1] || 'platform') }
  }
  if (unit.origin === 'library' || unit.path.startsWith('..') || Boolean(unit.config?.library) || prefix.length > 0) {
    const libSource = unit.source ?? (typeof unit.config?.library === 'string' ? unit.config.library : prefix || 'library')
    const isTenantLib = unit.config?.libraryScope === 'tenant' || libSource.startsWith('tenant:') || unit.path.includes('/tenant-libs/')
    return { origin: isTenantLib ? 'tenant-library' : 'workspace-library', source: libSource }
  }
  return { origin: 'project', source: 'project' }
}

/** Builds a Console Material Center detail URL for a palette part at the given scope. */
function buildMaterialUrl(state: IState | undefined, partId: string, origin: IPaletteOrigin): string {
  const tenant = state?.tenant ?? 'demo'
  const workspace = state?.workspace ?? state?.project?.split('/')[0] ?? 'acme'
  const project = state?.project?.split('/')[1] ?? state?.project ?? 'project'
  const scope = origin === 'workspace-library' ? 'workspace' : origin === 'tenant-library' ? 'tenant' : origin === 'platform' ? 'platform' : 'project'
  return `/t/${encodeURIComponent(tenant)}/w/${encodeURIComponent(workspace)}/p/${encodeURIComponent(project)}/materials?address=${encodeURIComponent(`part:${partId}`)}&scope=${scope}`
}

/** Appends a palette item to an insertion-ordered bucket map in O(1). */
function pushBucket(map: Map<string, IPaletteItem[]>, key: string, item: IPaletteItem): void {
  let list = map.get(key)
  if (list === undefined) {
    list = []
    map.set(key, list)
  }
  list.push(item)
}

/** Converts insertion-ordered buckets into titled `IPaletteGroup[]` arrays in O(G). */
function toGroups(
  origin: IPaletteOrigin,
  buckets: ReadonlyMap<string, readonly IPaletteItem[]>,
  prefixLabel: string,
  useBucketTitle = false
): IPaletteGroup[] {
  const out: IPaletteGroup[] = []
  for (const [source, items] of buckets) {
    const title = useBucketTitle ? source : origin === 'project' ? prefixLabel : `${prefixLabel} (${source})`
    out.push({ key: `${origin}:${source}`, origin, source, title, items })
  }
  return out
}

/** Projects categorized, preview-enriched droppable parts across all 4 scopes plus cell parts. */
export function computePalette(stores: {
  readonly project: { readonly state: IState | undefined }
  readonly ui?: { readonly locale?: 'en' | 'zh' }
}) {
  const state = stores.project.state
  const locale = stores.ui?.locale ?? 'en'
  const catalog = studioMessages[locale] ?? studioMessages.en
  const droppable: IPaletteItem[] = []
  const cells: IPaletteItem[] = []
  const projectBuckets = new Map<string, IPaletteItem[]>()
  const workspaceLibBuckets = new Map<string, IPaletteItem[]>()
  const tenantLibBuckets = new Map<string, IPaletteItem[]>()
  const platformBuckets = new Map<string, IPaletteItem[]>()

  for (const u of state?.units ?? []) {
    if (u.kind !== 'part' || u.id.startsWith('shadcn:tianshu-') || u.id.startsWith('studio:')) continue
    if (u.config?.role === 'cell') {
      const cellDisplay = resolvePartDisplayInfo(
        { id: u.id, config: u.config as Parameters<typeof resolvePartDisplayInfo>[0]['config'] },
        locale
      )
      cells.push({ id: u.id, isCell: true, badge: 'cell', label: cellDisplay.label })
      continue
    }
    const ed = (u.config as { readonly editor?: Record<string, unknown> } | undefined)?.editor
    const display = resolvePartDisplayInfo(
      { id: u.id, config: u.config as Parameters<typeof resolvePartDisplayInfo>[0]['config'] },
      locale
    )
    const rawCat = typeof ed?.category === 'string' ? ed.category.toLowerCase() : ''
    const mappedCatKey = CATEGORY_KEYS[rawCat]
    const catTitle =
      mappedCatKey !== undefined
        ? catalog[mappedCatKey]
        : display.category.length > 0
          ? display.category
          : catalog.catOther
    const rawExamples =
      ed?.examples ?? (u.config as { readonly examples?: unknown } | undefined)?.examples
    const examples = Array.isArray(rawExamples) ? rawExamples : []
    const { origin, source } = classifyPartOrigin(u)
    const item: IPaletteItem = {
      id: u.id,
      isCell: false,
      badge: u.config?.layout === 'free' ? 'free' : u.config?.container ? 'box' : '',
      materialUrl: buildMaterialUrl(state, u.id, origin),
      label: display.label,
      category: catTitle,
      description: display.description || undefined,
      propNames: Object.keys(u.config?.props ?? {}),
      isContainer: Boolean(u.config?.container),
      example: examples[0] && typeof examples[0] === 'object' ? (examples[0] as Readonly<Record<string, unknown>>) : undefined
    }
    droppable.push(item)
    if (origin === 'project') pushBucket(projectBuckets, source, item)
    else if (origin === 'workspace-library') pushBucket(workspaceLibBuckets, source, item)
    else if (origin === 'tenant-library') pushBucket(tenantLibBuckets, source, item)
    else pushBucket(platformBuckets, catTitle, item)
  }

  const projectGroups = toGroups('project', projectBuckets, catalog.paletteProject)
  const workspaceLibraryGroups = toGroups('workspace-library', workspaceLibBuckets, catalog.paletteWorkspaceLibraries)
  const tenantLibraryGroups = toGroups('tenant-library', tenantLibBuckets, catalog.paletteTenantLibraries)
  const platformGroups = toGroups('platform', platformBuckets, catalog.palettePlatform, true)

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
