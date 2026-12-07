/**
 * Layout designer tree operations. A custom layout is one tree: a `layout:grid` container whose
 * children are region nodes, each holding slot placeholders (`{ slot }`) that pages fill. The
 * editor projects the regions for the designer with `designerRegions`, applies each designer action
 * back onto the tree with `applyDesignerTreeAction`, and prepares the tree for saving with
 * `stripLiteralLabels`. Every function returns a new tree; inputs are never mutated.
 */
import type { ILayoutCell } from '../canvas/layout-grid.ts'
import type { INode, IUnit } from '../helpers/types.ts'
import { isBilingualLiteral, resolveI18nField } from './i18n-catalog.ts'
import {
  LayoutRegionKind,
  type ILayoutDesignerAction,
  type ILayoutDesignerRegion,
  type ILayoutGapStep
} from './layout-model.ts'

/** Slot that receives the page content; the region holding it is the primary region. */
export const CONTENT_SLOT = 'content'

/** Part id of each region kind. */
const REGION_PART: Readonly<Partial<Record<LayoutRegionKind, string>>> = {
  card: 'layout:card-region',
  native: 'layout:native-region',
  scale: 'layout:scale-region',
  draggable: 'layout:drag-region',
  dragScale: 'layout:drag-scale-region'
}

/** Kinds whose region the end user resizes; they keep the scale props. */
const SCALE_KINDS: ReadonlySet<LayoutRegionKind> = new Set([
  LayoutRegionKind.scale,
  LayoutRegionKind.dragScale
])

/** Part id of the grid container of a custom layout. */
const GRID_PART = 'layout:grid'

/** Props owned by a scale or drag-scale region; they are dropped for the other kinds. */
const SCALE_PROPS = ['axis', 'minWidth', 'minHeight'] as const

/** Cell keys of a region layout layer. */
const CELL_KEYS = ['colStart', 'colSpan', 'rowStart', 'rowSpan'] as const

/** Node id rule shared with every editor id field: lowercase kebab-case. */
const NODE_ID = /^[a-z][a-z0-9-]*$/

/** Column count of a new layout. */
const DEFAULT_COLUMNS = 12

/** Row height of a new layout, in px. */
const DEFAULT_ROW_HEIGHT_PX = 80

/** Device widths of the editor canvas; the narrower ones have their own breakpoint cells. */
export type ILayoutDeviceWidth = 'desktop' | 'tablet' | 'mobile'

/** Slot placeholder child of a region. */
export type ILayoutSlotChild = { readonly slot: string }

/** Page facts the designer needs: which layout it uses and which slots it fills. */
export type ILayoutPageRef = {
  readonly id: string
  readonly layout?: string
  readonly layoutSlots?: Readonly<Record<string, unknown>>
}

/** Inputs of `designerRegions`. */
export type IDesignerRegionsInput = {
  readonly units: readonly IUnit[] | undefined
  readonly locale: 'en' | 'zh'
  readonly deviceWidth: ILayoutDeviceWidth
  /** Saved layout id; empty for a layout that is not saved yet. */
  readonly layoutId: string
  readonly pages: readonly ILayoutPageRef[]
}

/** Grid settings shown by the designer. */
export type IDesignerGrid = {
  readonly columns: number
  readonly gapPx: number
  readonly rowHeightPx: number
}

/** One literal accessibility text (`aria.<name>`) moved out of the tree before saving. */
export type ILiteralLabel = {
  readonly nodeId: string
  readonly name: string
  readonly zh: string
  readonly en: string
}

/** Root of a new layout: an empty 12-column grid. */
export function newLayoutRoot(): INode {
  return {
    id: 'grid',
    part: GRID_PART,
    layout: {
      display: 'grid',
      columns: String(DEFAULT_COLUMNS),
      rowHeight: `${DEFAULT_ROW_HEIGHT_PX}px`
    },
    children: []
  }
}

/** True for a slot placeholder child. */
export function isSlotChild(child: unknown): child is ILayoutSlotChild {
  return typeof (child as { readonly slot?: unknown } | undefined)?.slot === 'string'
}

/** Region nodes of a layout tree, in creation order. */
function regionNodes(root: INode): readonly INode[] {
  return (root.children ?? []).filter((child) => !isSlotChild(child))
}

/** Slot names held by a region. */
function slotsOf(region: INode): readonly string[] {
  return ((region.children ?? []) as readonly unknown[])
    .filter(isSlotChild)
    .map((child) => child.slot)
}

/** Designer kind of a region part, or empty for a part the designer does not know. */
function kindOfPart(part: string): LayoutRegionKind | '' {
  // Bounded by the fixed `REGION_PART` table (five entries).
  for (const [kind, id] of Object.entries(REGION_PART))
    if (id === part) return kind as LayoutRegionKind
  return ''
}

/** Whole positive number from a layout value, or `fallback`. */
function whole(value: unknown, fallback: number): number {
  /** Parsed number. */
  const parsed = typeof value === 'number' ? value : Number.parseInt(String(value ?? ''), 10)
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback
}

/** Cell of a layout layer, filling missing keys with a one-cell placement. */
function cellOfLayer(layer: Readonly<Record<string, unknown>> | undefined): ILayoutCell {
  return {
    colStart: whole(layer?.colStart, 1),
    colSpan: whole(layer?.colSpan, 1),
    rowStart: whole(layer?.rowStart, 1),
    rowSpan: whole(layer?.rowSpan, 1)
  }
}

/** True when a layout layer places the node (has at least one cell key). */
function hasCell(layer: Readonly<Record<string, unknown>> | undefined): boolean {
  return layer !== undefined && CELL_KEYS.some((key) => layer[key] !== undefined)
}

/** Cell of a region at a device width: the breakpoint cell when there is one, else the base cell. */
function regionCell(region: INode, deviceWidth: ILayoutDeviceWidth): ILayoutCell {
  /** Breakpoint layout layer. */
  const narrow =
    deviceWidth === 'desktop'
      ? undefined
      : (region.responsive?.[deviceWidth]?.layout as Readonly<Record<string, unknown>> | undefined)
  return cellOfLayer(hasCell(narrow) ? narrow : region.layout)
}

/** Label of a region in `locale`: a catalog message, or the literal pair of an unsaved region. */
function regionLabel(
  units: readonly IUnit[] | undefined,
  value: unknown,
  locale: 'en' | 'zh'
): string {
  if (value === undefined) return ''
  /** Resolved bilingual label. */
  const resolved = resolveI18nField(units, value)
  return (locale === 'zh' ? resolved.zh : resolved.en) ?? ''
}

/** Slots of `layoutId` that pages fill, and whether any page uses the layout at all. */
function pageUse(
  layoutId: string,
  pages: readonly ILayoutPageRef[]
): { readonly applied: boolean; readonly filled: ReadonlySet<string> } {
  /** Filled slot names. */
  const filled = new Set<string>()
  /** True when a page uses the layout. */
  let applied = false
  for (const page of pages) {
    if (layoutId === '' || page.layout !== layoutId) continue
    applied = true
    for (const slot of Object.keys(page.layoutSlots ?? {})) filled.add(slot)
  }
  return { applied, filled }
}

/** Text of a numeric scale prop, empty when unset. */
function propText(value: unknown): string {
  return typeof value === 'number' || typeof value === 'string' ? String(value) : ''
}

/** Regions of a layout tree as the designer shows them. */
export function designerRegions(
  root: INode,
  input: IDesignerRegionsInput
): readonly ILayoutDesignerRegion[] {
  /** How pages use the layout. */
  const use = pageUse(input.layoutId, input.pages)
  return regionNodes(root).map((region) => {
    /** Slots held by the region. */
    const slots = slotsOf(region)
    /** True when the region holds the page content. */
    const primary = slots.includes(CONTENT_SLOT)
    return {
      id: region.id,
      label: regionLabel(input.units, region.aria?.label, input.locale),
      kind: kindOfPart(region.part),
      cell: regionCell(region, input.deviceWidth),
      primary,
      hasContent: (primary && use.applied) || slots.some((slot) => use.filled.has(slot)),
      axis: region.props?.axis === 'y' ? 'y' : 'x',
      minWidth: propText(region.props?.minWidth),
      minHeight: propText(region.props?.minHeight)
    }
  })
}

/** Grid columns, gap in px (through the spacing steps) and row height of a layout tree. */
export function designerGrid(root: INode, steps: readonly ILayoutGapStep[]): IDesignerGrid {
  /** Container layout layer. */
  const layer = root.layout ?? {}
  /** Gap token on the container. */
  const gap = typeof layer.gap === 'string' ? layer.gap : ''
  return {
    columns: whole(layer.columns, DEFAULT_COLUMNS),
    gapPx: steps.find((step) => step.token === gap)?.px ?? 0,
    rowHeightPx: whole(layer.rowHeight, DEFAULT_ROW_HEIGHT_PX)
  }
}

/** Slots declared by a layout tree: `content` is required, every other slot is optional. */
export function layoutSlotsOf(root: INode): Record<string, { readonly required?: true }> {
  /** Declared slots by name. */
  const slots: Record<string, { readonly required?: true }> = {}
  for (const region of regionNodes(root))
    for (const slot of slotsOf(region))
      slots[slot] = slot === CONTENT_SLOT ? { required: true } : {}
  return slots
}

/** Root with `regions` as its region children. */
function withRegions(root: INode, regions: readonly INode[]): INode {
  return { ...root, children: [...regions] }
}

/** Region with its cell written to the base layer, or to the breakpoint layer when narrower. */
function withCell(region: INode, cell: ILayoutCell, deviceWidth: ILayoutDeviceWidth): INode {
  if (deviceWidth === 'desktop') return { ...region, layout: { ...region.layout, ...cell } }
  /** Breakpoint spec of the region. */
  const spec = region.responsive?.[deviceWidth] ?? {}
  return {
    ...region,
    responsive: {
      ...region.responsive,
      [deviceWidth]: { ...spec, layout: { ...spec.layout, ...cell } }
    }
  }
}

/** Applies a cell map to the regions it names. */
function applyCells(
  regions: readonly INode[],
  cells: Readonly<Record<string, ILayoutCell>>,
  deviceWidth: ILayoutDeviceWidth
): INode[] {
  return regions.map((region) => {
    /** New cell of the region, if any. */
    const cell = cells[region.id]
    return cell === undefined ? region : withCell(region, cell, deviceWidth)
  })
}

/** `base`, or `base-2`, `base-3`... when `taken` holds it. */
function freeSlotName(base: string, taken: ReadonlySet<string>): string {
  if (!taken.has(base)) return base
  /** Candidate suffix. */
  let n = 2
  while (taken.has(`${base}-${n}`)) n += 1
  return `${base}-${n}`
}

/**
 * New card regions; the first takes the content slot when no region holds it yet. Each other new
 * region gets a slot named after its id, unless a renamed region still holds that name.
 */
function addedRegions(
  regions: readonly INode[],
  added: readonly { readonly id: string; readonly cell: ILayoutCell }[]
): INode[] {
  /** Slot names already held, including the ones this action gives out. */
  const taken = new Set(regions.flatMap(slotsOf))
  /** Regions created by this action. */
  const created: INode[] = []
  for (const { id, cell } of added) {
    /** Slot of the new region. */
    const slot = taken.has(CONTENT_SLOT) ? freeSlotName(id, taken) : CONTENT_SLOT
    taken.add(slot)
    created.push({
      id,
      part: REGION_PART.card as string,
      layout: { ...cell },
      children: [{ slot } as unknown as INode]
    })
  }
  return [...regions, ...created]
}

/** Regions without `ids`; the slots of removed regions move to `moveTo` when it is given. */
function removedRegions(
  regions: readonly INode[],
  ids: readonly string[],
  moveTo: string | undefined
): INode[] {
  /** Removed ids. */
  const gone = new Set(ids)
  /** Slot children of the removed regions. */
  const moved: INode[] = []
  for (const region of regions)
    if (gone.has(region.id))
      for (const child of region.children ?? []) if (isSlotChild(child)) moved.push(child)
  return regions
    .filter((region) => !gone.has(region.id))
    .map((region) =>
      region.id === moveTo && moved.length > 0
        ? { ...region, children: [...(region.children ?? []), ...moved] }
        : region
    )
}

/** Region with a new part for `kind`; scale props are kept only on scale and drag-scale regions. */
function withKind(region: INode, kind: LayoutRegionKind): INode | undefined {
  /** Part of the new kind. */
  const part = REGION_PART[kind]
  if (part === undefined) return undefined
  /** Props without the scale settings. */
  const props: Record<string, unknown> = { ...region.props }
  if (SCALE_KINDS.has(kind)) props.axis = props.axis === 'y' ? 'y' : 'x'
  else for (const key of SCALE_PROPS) delete props[key]
  /** Region with the new part. */
  const next: INode = { ...region, part, props }
  if (Object.keys(props).length === 0) delete next.props
  return next
}

/**
 * Regions with the content slot moved to `id`: the current primary region takes the slot that `id`
 * held (or its own id when `id` held none). `undefined` when `id` is missing or already holds the
 * content.
 */
function withPrimary(regions: readonly INode[], id: string): INode[] | undefined {
  /** Region that becomes primary. */
  const target = regions.find((region) => region.id === id)
  if (target === undefined || slotsOf(target).includes(CONTENT_SLOT)) return undefined
  /** Slot the target gives up. */
  const given = slotsOf(target).find((slot) => slot !== CONTENT_SLOT) ?? id
  return regions.map((region) => {
    if (region.id === id) return replaceSlot(region, given, CONTENT_SLOT, true)
    return replaceSlot(region, CONTENT_SLOT, given, false)
  })
}

/** Region with slot `from` renamed to `to`; adds `to` when `from` is missing and `add` is set. */
function replaceSlot(region: INode, from: string, to: string, add: boolean): INode {
  /** Current children. */
  const children = region.children ?? []
  if (!children.some((child) => isSlotChild(child) && child.slot === from))
    return add ? { ...region, children: [...children, { slot: to } as unknown as INode] } : region
  return {
    ...region,
    children: children.map((child) =>
      isSlotChild(child) && child.slot === from ? ({ slot: to } as unknown as INode) : child
    )
  }
}

/** Region with the scale settings of a `scale` action; `null` removes a minimum. */
function withScale(
  region: INode,
  action: Extract<ILayoutDesignerAction, { readonly type: 'scale' }>
): INode {
  /** Props after the change. */
  const props: Record<string, unknown> = { ...region.props }
  if (action.axis !== undefined) props.axis = action.axis
  if (action.minWidth === null) delete props.minWidth
  else if (action.minWidth !== undefined) props.minWidth = action.minWidth
  if (action.minHeight === null) delete props.minHeight
  else if (action.minHeight !== undefined) props.minHeight = action.minHeight
  return { ...region, props }
}

/** Container with new grid columns or gap token. */
function withGrid(
  root: INode,
  action: Extract<ILayoutDesignerAction, { readonly type: 'grid' }>
): INode {
  /** Container layout layer after the change. */
  const layout: Record<string, unknown> = { ...root.layout, display: 'grid' }
  if (action.columns !== undefined) layout.columns = String(action.columns)
  if (action.gap !== undefined) layout.gap = action.gap
  return { ...root, layout }
}

/** Regions with one region replaced by `map`, or `undefined` when the region is missing. */
function mapRegion(
  regions: readonly INode[],
  id: string,
  map: (region: INode) => INode | undefined
): INode[] | undefined {
  /** Index of the region. */
  const index = regions.findIndex((region) => region.id === id)
  if (index < 0) return undefined
  /** Replacement region. */
  const next = map(regions[index] as INode)
  if (next === undefined) return undefined
  return regions.map((region, i) => (i === index ? next : region))
}

/** Regions with region `id` renamed to `next`, refused when `next` is taken or not kebab-case. */
function renamedRegions(regions: readonly INode[], id: string, next: string): INode[] | undefined {
  if (!NODE_ID.test(next) || regions.some((region) => region.id === next)) return undefined
  return mapRegion(regions, id, (region) => ({ ...region, id: next }))
}

/** Region children after a region action, or `undefined` when the action does not apply. */
function regionsAfter(
  regions: readonly INode[],
  action: ILayoutDesignerAction,
  deviceWidth: ILayoutDeviceWidth
): INode[] | undefined {
  if (action.type === 'cells') return applyCells(regions, action.cells, deviceWidth)
  if (action.type === 'add') return addedRegions(regions, action.regions)
  if (action.type === 'remove')
    return applyCells(
      removedRegions(regions, action.ids, action.moveContentTo),
      action.cells,
      deviceWidth
    )
  if (action.type === 'kind') return mapRegion(regions, action.id, (r) => withKind(r, action.kind))
  if (action.type === 'primary') return withPrimary(regions, action.id)
  if (action.type === 'rename') return renamedRegions(regions, action.id, action.next)
  if (action.type === 'scale') return mapRegion(regions, action.id, (r) => withScale(r, action))
  return undefined
}

/**
 * Tree after one designer action. Returns `undefined` when the action does not change the tree
 * (selection, names, save, apply, close) or is refused (unknown region, taken id).
 */
export function applyDesignerTreeAction(
  root: INode,
  action: ILayoutDesignerAction,
  deviceWidth: ILayoutDeviceWidth
): INode | undefined {
  if (action.type === 'grid') return withGrid(root, action)
  /** Region children after the action. */
  const regions = regionsAfter(regionNodes(root), action, deviceWidth)
  return regions === undefined ? undefined : withRegions(root, regions)
}

/** Node without literal accessibility texts; each one taken out is pushed to `labels`. */
function withoutLiteralAria(node: INode, labels: ILiteralLabel[]): INode {
  if (node.aria === undefined) return node
  /** Accessibility layer without literal texts. */
  const aria: Record<string, unknown> = { ...node.aria }
  for (const [name, value] of Object.entries(node.aria)) {
    if (!isBilingualLiteral(value)) continue
    labels.push({ nodeId: node.id, name, zh: value.zh, en: value.en })
    delete aria[name]
  }
  /** Node with the remaining accessibility layer. */
  const next = { ...node, aria } as INode
  if (Object.keys(aria).length === 0) delete next.aria
  return next
}

/**
 * Tree without literal accessibility texts (on the grid container and on every region), and the
 * texts taken out. A saved layout keeps no UI text: the editor writes each one to the messages
 * catalog after the layout file exists.
 */
export function stripLiteralLabels(root: INode): {
  readonly root: INode
  readonly labels: readonly ILiteralLabel[]
} {
  /** Texts taken out, container first, then regions in order. */
  const labels: ILiteralLabel[] = []
  /** Container without literal texts. */
  const container = withoutLiteralAria(root, labels)
  /** Regions without literal texts. */
  const regions = regionNodes(root).map((region) => withoutLiteralAria(region, labels))
  return { root: withRegions(container, regions), labels }
}

/**
 * Kebab-case layout id from the English name, unique among `taken` (`ops-board`, `ops-board-2`,
 * ...). A name with no Latin letters or digits falls back to `layout`.
 */
export function layoutIdFromName(name: string, taken: ReadonlySet<string>): string {
  /** Slug of the name. */
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  /** Base id, starting with a letter. */
  const base = /^[a-z]/.test(slug) ? slug : 'layout'
  if (!taken.has(base)) return base
  /** Candidate suffix. */
  let n = 2
  while (taken.has(`${base}-${n}`)) n += 1
  return `${base}-${n}`
}
