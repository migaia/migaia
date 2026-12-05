/**
 * Palette projection: filters console-internal parts, enriches items with `editor` metadata (label,
 * category, description, key props), and groups parts by 4 scopes and localized categories with
 * Material Center detail links.
 */
import { defineDerive, normalizeUiLocale, resolvePartDisplayInfo } from '@migaia/part-host'
import { resolvePaletteCategory } from '../helpers/palette-category.ts'
import { buildMaterialUrl, classifyPartOrigin } from '../helpers/palette-classify.ts'
import { studioMessages } from '../messages/studio.ts'
import type { IPaletteItem, IState } from '../types.ts'
import type { IPaletteGroup, IPaletteOrigin } from '../types-ext.ts'

/** Appends a palette item to an insertion-ordered bucket map in O(1). */
function pushBucket(map: Map<string, IPaletteItem[]>, key: string, item: IPaletteItem): void {
  let list = map.get(key)
  if (list === undefined) {
    list = []
    map.set(key, list)
  }
  list.push(item)
}

/**
 * Part `id` is used inside: the first (outermost) part its `editor.preview.parents` names, or
 * undefined when it declares none or names itself.
 */
function ownerOf(id: string, editor: Readonly<Record<string, unknown>> | undefined) {
  /** Declared preview parents, outermost first. */
  const parents = (editor?.preview as { readonly parents?: unknown } | undefined)?.parents
  /** Part of the outermost parent. */
  const part = Array.isArray(parents)
    ? (parents[0] as { readonly part?: unknown })?.part
    : undefined
  return typeof part === 'string' && part !== '' && part !== id ? part : undefined
}

/** Converts insertion-ordered category buckets into `IPaletteGroup[]` arrays in O(G). */
function toGroups(
  origin: IPaletteOrigin,
  buckets: ReadonlyMap<string, readonly IPaletteItem[]>
): IPaletteGroup[] {
  const out: IPaletteGroup[] = []
  for (const [categoryTitle, items] of buckets) {
    out.push({
      key: `${origin}:${categoryTitle}`,
      origin,
      source: categoryTitle,
      title: categoryTitle,
      items
    })
  }
  return out
}

/**
 * Projects categorized, preview-enriched droppable parts grouped across all 4 scopes plus cell
 * parts.
 */
export function computePalette(stores: {
  readonly project: { readonly state: IState | undefined }
  readonly ui?: { readonly locale?: 'en' | 'zh' }
}) {
  const state = stores.project.state
  const locale = normalizeUiLocale(stores.ui?.locale)
  const catalog = studioMessages[locale]
  const cells: IPaletteItem[] = []
  const projectBuckets = new Map<string, IPaletteItem[]>()
  const workspaceLibBuckets = new Map<string, IPaletteItem[]>()
  const tenantLibBuckets = new Map<string, IPaletteItem[]>()
  const platformBuckets = new Map<string, IPaletteItem[]>()

  for (const u of state?.units ?? []) {
    if (u.kind !== 'part' || u.id.startsWith('shadcn:tianshu-') || u.id.startsWith('studio:'))
      continue
    const display = resolvePartDisplayInfo(
      { id: u.id, config: u.config as Parameters<typeof resolvePartDisplayInfo>[0]['config'] },
      locale
    )
    if (u.config?.role === 'cell') {
      cells.push({
        id: u.id,
        isCell: true,
        badge: 'cell',
        label: display.label,
        hasTitle: display.hasTitle,
        labelVariant: display.hasTitle ? 'inherit' : 'mono'
      })
      continue
    }
    const ed = (u.config as { readonly editor?: Record<string, unknown> } | undefined)?.editor
    const rawCat = typeof ed?.category === 'string' ? ed.category.toLowerCase() : ''
    const catTitle = resolvePaletteCategory(rawCat, display.category, catalog)
    const { origin } = classifyPartOrigin(u)
    const item: IPaletteItem = {
      id: u.id,
      isCell: false,
      badge: u.config?.layout === 'free' ? 'free' : u.config?.container ? 'box' : '',
      materialUrl: buildMaterialUrl(state, u.id, origin),
      label: display.label,
      hasTitle: display.hasTitle,
      category: catTitle,
      description: display.description || undefined,
      propNames: Object.keys(u.config?.props ?? {}),
      isContainer: Boolean(u.config?.container),
      owner: ownerOf(u.id, ed)
    }
    if (origin === 'project') pushBucket(projectBuckets, catTitle, item)
    else if (origin === 'workspace-library') pushBucket(workspaceLibBuckets, catTitle, item)
    else if (origin === 'tenant-library') pushBucket(tenantLibBuckets, catTitle, item)
    else pushBucket(platformBuckets, catTitle, item)
  }

  const projectGroups = toGroups('project', projectBuckets)
  const workspaceLibraryGroups = toGroups('workspace-library', workspaceLibBuckets)
  const tenantLibraryGroups = toGroups('tenant-library', tenantLibBuckets)
  const platformGroups = toGroups('platform', platformBuckets)
  const scopes = [
    {
      key: 'project',
      testId: 'palette-group-project',
      scopeTitle: catalog.paletteProject,
      emptyLabel: catalog.paletteProjectEmpty,
      defaultOpen: true,
      groups: projectGroups
    },
    {
      key: 'workspace-library',
      testId: 'palette-group-workspace-library',
      scopeTitle: catalog.paletteWorkspaceLibraries,
      emptyLabel: catalog.paletteWorkspaceLibraryEmpty,
      defaultOpen: true,
      groups: workspaceLibraryGroups
    },
    {
      key: 'tenant-library',
      testId: 'palette-group-tenant-library',
      scopeTitle: catalog.paletteTenantLibraries,
      emptyLabel: catalog.paletteTenantLibraryEmpty,
      defaultOpen: true,
      groups: tenantLibraryGroups
    },
    {
      key: 'platform',
      testId: 'palette-group-platform',
      scopeTitle: catalog.palettePlatform,
      emptyLabel: catalog.palettePluginEmpty,
      defaultOpen: true,
      groups: platformGroups
    }
  ]

  return { cells, hasCells: cells.length > 0, scopes }
}

export default defineDerive({
  reads: ['project.state', 'ui.locale'],
  compute: 'computePalette'
})
