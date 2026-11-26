/**
 * Palette projection: splits scanned parts into droppable canvas parts grouped by origin
 * (`Project`, `Libraries (<source>)`, `Plugins (<source>)`) and custom cell parts.
 */
import { defineDerive } from '@migaia/part-host'
import { studioMessages } from '../messages/studio.ts'
import type { IPaletteItem, IState, IUnit } from '../types.ts'
import type { IPaletteGroup, IPaletteOrigin } from '../types-ext.ts'

/** Infers origin tier and source label for a scanned part unit. */
function classifyPartOrigin(unit: IUnit): {
  readonly origin: IPaletteOrigin
  readonly source: string
} {
  /** Prefix before `:` in qualified unit ids, if any. */
  const colonIdx = unit.id.indexOf(':')
  /** Namespace prefix derived from `unit.id`. */
  const prefix = colonIdx > 0 ? unit.id.slice(0, colonIdx) : ''
  if (unit.origin === 'plugin' || unit.path.startsWith('plugins/')) {
    /** Plugin namespace source name. */
    const pluginSource = unit.source ?? (prefix || unit.path.split('/')[1] || 'plugin')
    return { origin: 'plugin', source: pluginSource }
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
    return { origin: 'library', source: libSource }
  }
  return { origin: 'project', source: 'project' }
}

/** Appends a palette item to an insertion-ordered source bucket map in O(1). */
function pushSourceBucket(
  buckets: Map<string, IPaletteItem[]>,
  source: string,
  item: IPaletteItem
): void {
  /** Existing or newly allocated bucket for `source`. */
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
  /** Materialized group entries preserving scan order. */
  const out: IPaletteGroup[] = []
  for (const [source, items] of buckets) {
    /** Human-readable group title (`Project`, `Libraries (<source>)`, or `Plugins (<source>)`). */
    const title = origin === 'project' ? prefixLabel : `${prefixLabel} (${source})`
    out.push({ key: `${origin}:${source}`, origin, source, title, items })
  }
  return out
}

/**
 * Projects droppable parts (flat + grouped by origin/source) and cell parts from scanned project
 * state.
 */
export function computePalette(stores: {
  readonly project: { readonly state: IState | undefined }
  readonly ui?: { readonly locale?: 'en' | 'zh' }
}) {
  /** All scanned project, library, and plugin units. */
  const units = stores.project.state?.units ?? []
  /** Flat droppable canvas parts retained for backward compatibility. */
  const droppable: IPaletteItem[] = []
  /** Non-droppable DataTable cell parts (`role: 'cell'`). */
  const cells: IPaletteItem[] = []
  /** Project-local droppable part buckets. */
  const projectBuckets = new Map<string, IPaletteItem[]>()
  /** Library droppable part buckets keyed by library source. */
  const libraryBuckets = new Map<string, IPaletteItem[]>()
  /** Plugin droppable part buckets keyed by plugin source. */
  const pluginBuckets = new Map<string, IPaletteItem[]>()

  for (const u of units) {
    if (u.kind !== 'part') continue
    if (u.config?.role === 'cell') {
      cells.push({ id: u.id, isCell: true, badge: 'cell' })
      continue
    }
    /** Badge tag showing layout/container hints. */
    const badge = u.config?.layout === 'free' ? 'free' : u.config?.container ? 'box' : ''
    /** Constructed palette item entry. */
    const item: IPaletteItem = { id: u.id, isCell: false, badge }
    droppable.push(item)
    const { origin, source } = classifyPartOrigin(u)
    if (origin === 'project') pushSourceBucket(projectBuckets, source, item)
    else if (origin === 'library') pushSourceBucket(libraryBuckets, source, item)
    else pushSourceBucket(pluginBuckets, source, item)
  }

  /** Localized group headings for the active UI locale. */
  const catalog = studioMessages[stores.ui?.locale ?? 'en'] ?? studioMessages.en
  /** Grouped project-local parts. */
  const projectGroups = toGroups('project', projectBuckets, catalog.paletteProject)
  /** Grouped declared library parts. */
  const libraryGroups = toGroups('library', libraryBuckets, catalog.paletteLibraries)
  /** Grouped registered plugin parts. */
  const pluginGroups = toGroups('plugin', pluginBuckets, catalog.palettePlugins)

  return {
    droppable,
    cells,
    hasCells: cells.length > 0,
    projectGroups,
    libraryGroups,
    pluginGroups
  }
}

export default defineDerive({
  reads: ['project.state', 'ui.locale'],
  compute: 'computePalette'
})
