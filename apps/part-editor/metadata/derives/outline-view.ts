/**
 * Page outline projection: one row per outline entry of the page tree, with its indent steps, its
 * text and part label, its highlight tone, and for node rows the structure menu entries with their
 * shortcuts and what the node and the project allow; the selected node's entries also serve the
 * canvas right-click menu.
 */
import { defineDerive, normalizeUiLocale, resolvePartDisplayInfo } from '@migaia/part-host'
import { menuItems, type IMenuItem } from '../helpers/outline-menu.ts'
import { outlineEntries, type IOutlineEntry } from '../helpers/outline-rows.ts'
import { isProjectReadOnly } from '../helpers/project-access.ts'
import { buildPartLookup, lookupPart, type IPartLookup } from '../helpers/tree.ts'
import { studioMessages } from '../messages/studio.ts'
import type { IPage, IProjectSummary, IState } from '../types.ts'

/** Message catalog of one UI locale. */
type ICatalog = (typeof studioMessages)[keyof typeof studioMessages]

/** Message key of the localized name of each well-known slot; other slots show their own name. */
const SLOT_LABEL_KEYS = {
  default: 'slotDefault',
  header: 'slotHeader',
  footer: 'slotFooter',
  trigger: 'slotTrigger',
  content: 'slotContent'
} as const satisfies Record<string, keyof ICatalog>

/** What every row of one view shares. */
type IRowContext = {
  readonly catalog: ICatalog
  readonly locale: 'en' | 'zh'
  readonly lookup: IPartLookup
  readonly selected: string | undefined
  readonly hovered: string | undefined
  readonly readOnly: boolean
  readonly multi: boolean
  readonly rootId: string
}

/** Keyed indent steps of a row at `depth`. */
function indentOf(depth: number): readonly { readonly key: string }[] {
  return Array.from({ length: depth }, (_, step) => ({ key: String(step) }))
}

/** Row of node entry `entry`. */
function nodeRow(entry: IOutlineEntry & { readonly kind: 'node' }, ctx: IRowContext) {
  /** Node of the row. */
  const node = entry.node
  /** Localized part title, or the part id when the part has none. */
  const part = resolvePartDisplayInfo(
    { id: node.part, config: lookupPart(ctx.lookup, node.part)?.config },
    ctx.locale
  )
  /** Highlight tone: selected wins over hovered. */
  const tone = ctx.selected === node.id ? 'selected' : ctx.hovered === node.id ? 'hovered' : 'idle'
  return {
    key: `node:${node.id}`,
    isSlot: false,
    nodeId: node.id,
    slot: '',
    indent: indentOf(entry.depth),
    text: node.id,
    label: entry.template ? ctx.catalog.columnTemplateBadge : part.label,
    labelVariant: entry.template || part.hasTitle ? 'inherit' : 'mono',
    tone,
    menuItems: menuItems(entry, ctx)
  }
}

/** Row of slot entry `entry`. */
function slotRow(entry: IOutlineEntry & { readonly kind: 'slot' }, catalog: ICatalog) {
  /** Localized slot name. */
  const name = Object.hasOwn(SLOT_LABEL_KEYS, entry.name)
    ? catalog[SLOT_LABEL_KEYS[entry.name as keyof typeof SLOT_LABEL_KEYS]]
    : entry.name
  return {
    key: `slot:${entry.owner.id}:${entry.name}`,
    isSlot: true,
    nodeId: entry.owner.id,
    slot: entry.name,
    indent: indentOf(entry.depth),
    text: catalog.outlineSlot.replace('{name}', name),
    label: '',
    labelVariant: 'inherit',
    tone: 'idle',
    menuItems: [] as IMenuItem[]
  }
}

/**
 * Structure menu entries of the selected node row, for the canvas right-click menu; empty when no
 * node is selected.
 */
function selectedMenu(
  rows: readonly {
    readonly isSlot: boolean
    readonly nodeId: string
    readonly menuItems: IMenuItem[]
  }[],
  selected: string | undefined
): IMenuItem[] {
  if (selected === undefined) return []
  return rows.find((row) => !row.isSlot && row.nodeId === selected)?.menuItems ?? []
}

/** Page outline view model. */
export function computeOutlineView(stores: {
  readonly draft: {
    readonly page: IPage | undefined
    readonly selected: string | undefined
    readonly hovered: string | undefined
    readonly multiSelectMode: boolean
  }
  readonly project: {
    readonly projectId: string
    readonly projects: readonly IProjectSummary[]
    readonly state: IState | undefined
  }
  readonly ui: { readonly locale: 'en' | 'zh' }
}) {
  /** Root of the page tree. */
  const root = stores.draft.page?.root
  if (root === undefined) return { hasRoot: false, rows: [], selectedMenuItems: [] as IMenuItem[] }
  /** UI locale of the labels. */
  const locale = normalizeUiLocale(stores.ui.locale)
  /** Shared row inputs. */
  const ctx: IRowContext = {
    catalog: studioMessages[locale],
    locale,
    lookup: buildPartLookup(stores.project.state?.units ?? []),
    selected: stores.draft.selected,
    hovered: stores.draft.hovered,
    readOnly: isProjectReadOnly(stores.project),
    multi: stores.draft.multiSelectMode,
    rootId: root.id
  }
  /** Outline rows in tree order. */
  const rows = outlineEntries(root, ctx.lookup).map((entry) =>
    entry.kind === 'node' ? nodeRow(entry, ctx) : slotRow(entry, ctx.catalog)
  )
  return { hasRoot: true, rows, selectedMenuItems: selectedMenu(rows, ctx.selected) }
}

export default defineDerive({
  reads: [
    'draft.page',
    'draft.selected',
    'draft.hovered',
    'draft.multiSelectMode',
    'project.projectId',
    'project.projects',
    'project.state',
    'ui.locale'
  ],
  compute: 'computeOutlineView'
})
