/**
 * Palette projection: filters console-internal parts, enriches items with `editor` metadata
 * (label, category, description, key props, examples), and groups parts by 4 scopes and readable
 * categories with Material Center detail links.
 */
import { defineDerive } from '@migaia/part-host'
import { humanPartName } from '@migaia/part-plugin-studio'
import { studioMessages } from '../messages/studio.ts'
import type { IPaletteItem, IState, IUnit } from '../types.ts'
import type { IPaletteGroup, IPaletteOrigin } from '../types-ext.ts'

/** Readable category labels for platform palette grouping. */
const CATEGORY_LABELS: Readonly<Record<string, readonly [string, string]>> = {
  layout: ['Layout', '布局'],
  form: ['Form & Input', '表单与输入'],
  input: ['Form & Input', '表单与输入'],
  display: ['Data Display', '数据展示'],
  data: ['Data Display', '数据展示'],
  navigation: ['Navigation', '导航'],
  overlay: ['Overlay', '浮层与弹窗'],
  feedback: ['Feedback', '反馈与状态'],
  chart: ['Charts & Graphics', '图表与图形'],
  graphics: ['Charts & Graphics', '图表与图形'],
  other: ['Components', '通用部件']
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
  const droppable: IPaletteItem[] = []
  const cells: IPaletteItem[] = []
  const projectBuckets = new Map<string, IPaletteItem[]>()
  const workspaceLibBuckets = new Map<string, IPaletteItem[]>()
  const tenantLibBuckets = new Map<string, IPaletteItem[]>()
  const platformBuckets = new Map<string, IPaletteItem[]>()

  for (const u of state?.units ?? []) {
    if (u.kind !== 'part' || u.id.startsWith('shadcn:tianshu-') || u.id.startsWith('studio:')) continue
    if (u.config?.role === 'cell') {
      cells.push({ id: u.id, isCell: true, badge: 'cell' })
      continue
    }
    const ed = (u.config as { readonly editor?: Record<string, unknown> } | undefined)?.editor
    const pair = CATEGORY_LABELS[typeof ed?.category === 'string' ? ed.category.toLowerCase() : 'other'] ?? CATEGORY_LABELS.other
    const catTitle = locale === 'zh' ? pair[1] : pair[0]
    const rawExamples =
      ed?.examples ?? (u.config as { readonly examples?: unknown } | undefined)?.examples
    const examples = Array.isArray(rawExamples) ? rawExamples : []
    const { origin, source } = classifyPartOrigin(u)
    const item: IPaletteItem = {
      id: u.id,
      isCell: false,
      badge: u.config?.layout === 'free' ? 'free' : u.config?.container ? 'box' : '',
      materialUrl: buildMaterialUrl(state, u.id, origin),
      label: humanPartName(u.id, typeof ed?.label === 'string' ? ed.label : undefined, locale),
      category: catTitle,
      description: typeof ed?.description === 'string' ? ed.description : undefined,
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

  const catalog = studioMessages[locale] ?? studioMessages.en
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
