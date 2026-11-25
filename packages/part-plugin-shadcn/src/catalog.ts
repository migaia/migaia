/**
 * The component table: the 66 shadcn/ui components of the official list, each with its palette
 * group, root part, sub-entry, parts, fragments, effects, the official sub-components merged into a
 * part (with the reason) and intentional deviations. Coverage tests compare it with the official
 * list fixture and with what the plugin registers.
 */
import { MergedReason, ShadcnNote } from './text.ts'

/** Palette groups (`editor.subcategory`) of the parts. */
export const ShadcnGroup = {
  overlay: 'overlay',
  menu: 'menu',
  form: 'form',
  disclosure: 'disclosure',
  display: 'display',
  navigation: 'navigation',
  conversation: 'conversation',
  layout: 'layout',
  feedback: 'feedback',
  typography: 'typography'
} as const

/** One palette group. */
export type ShadcnGroup = keyof typeof ShadcnGroup

/** Sub-entries holding the components with heavy dependencies; loaded on first render. */
export const ShadcnSubpath = {
  calendar: 'calendar',
  carousel: 'carousel',
  command: 'command',
  'code-block': 'code-block',
  drawer: 'drawer',
  'input-otp': 'input-otp',
  resizable: 'resizable',
  toast: 'toast'
} as const

/** One sub-entry name. */
export type ShadcnSubpath = keyof typeof ShadcnSubpath

/** Whether the plugin injects the stylesheet into the host document. */
export const ShadcnStyles = { inject: 'inject', none: 'none' } as const

/** One style mode. */
export type ShadcnStyles = keyof typeof ShadcnStyles

/** The 66 official components, keyed as on the official list (kebab case). */
export const ShadcnComponent = {
  accordion: 'accordion',
  alert: 'alert',
  'alert-dialog': 'alert-dialog',
  'aspect-ratio': 'aspect-ratio',
  attachment: 'attachment',
  avatar: 'avatar',
  badge: 'badge',
  breadcrumb: 'breadcrumb',
  bubble: 'bubble',
  button: 'button',
  'button-group': 'button-group',
  calendar: 'calendar',
  card: 'card',
  carousel: 'carousel',
  chart: 'chart',
  checkbox: 'checkbox',
  'code-block': 'code-block',
  collapsible: 'collapsible',
  combobox: 'combobox',
  command: 'command',
  'context-menu': 'context-menu',
  'data-table': 'data-table',
  'date-picker': 'date-picker',
  dialog: 'dialog',
  direction: 'direction',
  drawer: 'drawer',
  'dropdown-menu': 'dropdown-menu',
  empty: 'empty',
  field: 'field',
  'hover-card': 'hover-card',
  input: 'input',
  'input-group': 'input-group',
  'input-otp': 'input-otp',
  item: 'item',
  kbd: 'kbd',
  label: 'label',
  marker: 'marker',
  menubar: 'menubar',
  message: 'message',
  'message-scroller': 'message-scroller',
  'native-select': 'native-select',
  'navigation-menu': 'navigation-menu',
  pagination: 'pagination',
  popover: 'popover',
  progress: 'progress',
  questionnaire: 'questionnaire',
  'radio-group': 'radio-group',
  resizable: 'resizable',
  'scroll-area': 'scroll-area',
  select: 'select',
  separator: 'separator',
  sheet: 'sheet',
  sidebar: 'sidebar',
  skeleton: 'skeleton',
  slider: 'slider',
  spinner: 'spinner',
  switch: 'switch',
  table: 'table',
  tabs: 'tabs',
  textarea: 'textarea',
  toast: 'toast',
  toggle: 'toggle',
  'toggle-group': 'toggle-group',
  tooltip: 'tooltip',
  trace: 'trace',
  typography: 'typography'
} as const

/** One component key. */
export type ShadcnComponent = keyof typeof ShadcnComponent

/** One row of the component table. Part, fragment and effect ids are written without `@1`. */
export type IShadcnComponentEntry = {
  readonly group: ShadcnGroup
  /** Root part id (without major); `null` for components delivered only as fragments. */
  readonly root: string | null
  /** Sub-entry holding the implementation; `null` for the main entry. */
  readonly subpath: ShadcnSubpath | null
  readonly parts: readonly string[]
  readonly fragments: readonly string[]
  readonly effects: readonly string[]
  /** Official sub-component name → why it is part of another part instead of its own part. */
  readonly merged: Readonly<Record<string, string>>
  /** Intentional deviations from the official page. */
  readonly notes: readonly string[]
}

/** Optional fields of a table row; omitted ones default to empty. */
type IEntryInput = {
  readonly group: ShadcnGroup
  readonly root?: string | null
  readonly subpath?: ShadcnSubpath
  readonly parts?: readonly string[]
  readonly fragments?: readonly string[]
  readonly effects?: readonly string[]
  readonly merged?: Readonly<Record<string, string>>
  readonly notes?: readonly string[]
}

/** Part names `<prefix>-<suffix>` for each suffix. */
function prefixed(prefix: string, suffixes: readonly string[]): string[] {
  return suffixes.map((suffix) => `${prefix}-${suffix}`)
}

/** Suffixes of the three Radix menu families (context menu, dropdown menu, menubar). */
const MENU_SUFFIXES = [
  'content',
  'item',
  'checkbox-item',
  'radio-group',
  'radio-item',
  'label',
  'separator',
  'shortcut',
  'group',
  'sub',
  'sub-trigger',
  'sub-content'
] as const

/** Suffixes of the four dialog-like families (dialog, sheet, drawer, and the head of alert dialog). */
const DIALOG_SUFFIXES = [
  'root',
  'trigger',
  'content',
  'header',
  'footer',
  'title',
  'description'
] as const

/** Portal and Overlay are internal structure of the content part. */
const PORTAL_OVERLAY = { Portal: MergedReason.portal, Overlay: MergedReason.overlay } as const

/** Table input: written compactly, expanded once into `SHADCN_COMPONENTS`. */
const TABLE: Readonly<Record<ShadcnComponent, IEntryInput>> = {
  accordion: {
    group: 'disclosure',
    parts: prefixed('accordion', ['root', 'item', 'trigger', 'content'])
  },
  alert: { group: 'display', parts: prefixed('alert', ['root', 'title', 'description']) },
  'alert-dialog': {
    group: 'overlay',
    parts: prefixed('alert-dialog', [...DIALOG_SUFFIXES, 'action', 'cancel']),
    fragments: ['confirm-dialog'],
    merged: PORTAL_OVERLAY
  },
  'aspect-ratio': { group: 'layout', root: 'aspect-ratio', parts: ['aspect-ratio'] },
  attachment: {
    group: 'display',
    parts: prefixed('attachment', [
      'root',
      'media',
      'content',
      'title',
      'description',
      'actions',
      'action',
      'trigger',
      'group'
    ])
  },
  avatar: { group: 'display', parts: prefixed('avatar', ['root', 'image', 'fallback']) },
  badge: { group: 'display', root: 'badge', parts: ['badge'] },
  breadcrumb: {
    group: 'navigation',
    parts: prefixed('breadcrumb', ['root', 'list', 'item', 'link', 'page', 'separator', 'ellipsis'])
  },
  bubble: {
    group: 'conversation',
    parts: prefixed('bubble', ['root', 'content', 'reactions', 'group'])
  },
  button: { group: 'form', root: 'button', parts: ['button'], merged: { Slot: MergedReason.slot } },
  'button-group': {
    group: 'form',
    parts: prefixed('button-group', ['root', 'text', 'separator'])
  },
  calendar: {
    group: 'form',
    root: 'calendar',
    subpath: 'calendar',
    parts: ['calendar'],
    merged: { CalendarDayButton: MergedReason.dayPicker }
  },
  card: {
    group: 'display',
    parts: prefixed('card', [
      'root',
      'header',
      'title',
      'description',
      'action',
      'content',
      'footer'
    ])
  },
  carousel: {
    group: 'display',
    subpath: 'carousel',
    parts: prefixed('carousel', ['root', 'content', 'item', 'previous', 'next'])
  },
  chart: {
    group: 'display',
    root: null,
    fragments: ['chart'],
    merged: {
      ChartContainer: MergedReason.chart,
      ChartTooltip: MergedReason.chart,
      ChartTooltipContent: MergedReason.chart,
      ChartLegend: MergedReason.chart,
      ChartLegendContent: MergedReason.chart
    }
  },
  checkbox: {
    group: 'form',
    root: 'checkbox',
    parts: ['checkbox'],
    merged: { CheckboxIndicator: MergedReason.indicator }
  },
  'code-block': {
    group: 'display',
    subpath: 'code-block',
    parts: prefixed('code-block', [
      'root',
      'header',
      'title',
      'actions',
      'copy-button',
      'content',
      'line',
      'footer'
    ]),
    merged: { useHighlightedCode: MergedReason.highlight }
  },
  collapsible: {
    group: 'disclosure',
    parts: prefixed('collapsible', ['root', 'trigger', 'content'])
  },
  combobox: { group: 'form', root: null, subpath: 'command', fragments: ['combobox'] },
  command: {
    group: 'menu',
    subpath: 'command',
    parts: prefixed('command', [
      'root',
      'input',
      'list',
      'empty',
      'group',
      'item',
      'separator',
      'shortcut'
    ]),
    fragments: ['command-dialog'],
    merged: { CommandDialog: MergedReason.commandDialog }
  },
  'context-menu': {
    group: 'menu',
    parts: prefixed('context-menu', ['root', 'trigger', ...MENU_SUFFIXES]),
    merged: { ContextMenuPortal: MergedReason.portal }
  },
  'data-table': { group: 'display', root: null, fragments: ['data-table'] },
  'date-picker': { group: 'form', root: null, subpath: 'calendar', fragments: ['date-picker'] },
  dialog: {
    group: 'overlay',
    parts: prefixed('dialog', [...DIALOG_SUFFIXES, 'close']),
    merged: PORTAL_OVERLAY
  },
  direction: {
    group: 'layout',
    root: 'direction-provider',
    parts: ['direction-provider'],
    merged: { useDirection: MergedReason.hook }
  },
  drawer: {
    group: 'overlay',
    subpath: 'drawer',
    parts: prefixed('drawer', [...DIALOG_SUFFIXES, 'close']),
    merged: PORTAL_OVERLAY
  },
  'dropdown-menu': {
    group: 'menu',
    parts: prefixed('dropdown-menu', ['root', 'trigger', ...MENU_SUFFIXES]),
    merged: { DropdownMenuPortal: MergedReason.portal }
  },
  empty: {
    group: 'display',
    parts: prefixed('empty', ['root', 'header', 'media', 'title', 'description', 'content'])
  },
  field: {
    group: 'form',
    parts: prefixed('field', [
      'root',
      'content',
      'label',
      'title',
      'description',
      'error',
      'group',
      'legend',
      'separator',
      'set'
    ])
  },
  'hover-card': {
    group: 'overlay',
    parts: prefixed('hover-card', ['root', 'trigger', 'content']),
    merged: { HoverCardPortal: MergedReason.portal }
  },
  input: { group: 'form', root: 'input', parts: ['input'] },
  'input-group': {
    group: 'form',
    parts: prefixed('input-group', ['root', 'addon', 'button', 'text', 'input', 'textarea'])
  },
  'input-otp': {
    group: 'form',
    subpath: 'input-otp',
    parts: prefixed('input-otp', ['root', 'group', 'slot', 'separator'])
  },
  item: {
    group: 'display',
    parts: prefixed('item', [
      'root',
      'media',
      'content',
      'title',
      'description',
      'actions',
      'header',
      'footer',
      'group',
      'separator'
    ])
  },
  kbd: { group: 'display', root: 'kbd', parts: ['kbd', 'kbd-group'] },
  label: { group: 'form', root: 'label', parts: ['label'] },
  marker: { group: 'conversation', parts: prefixed('marker', ['root', 'content', 'icon']) },
  menubar: {
    group: 'menu',
    parts: prefixed('menubar', ['root', 'menu', 'trigger', ...MENU_SUFFIXES]),
    merged: { MenubarPortal: MergedReason.portal }
  },
  message: {
    group: 'conversation',
    parts: prefixed('message', ['root', 'avatar', 'content', 'group', 'header', 'footer'])
  },
  'message-scroller': {
    group: 'conversation',
    parts: prefixed('message-scroller', ['root', 'viewport', 'content', 'item', 'button']),
    merged: {
      MessageScrollerProvider: MergedReason.provider,
      useMessageScroller: MergedReason.hook,
      useMessageScrollerItem: MergedReason.hook,
      useScrollToBottom: MergedReason.hook
    }
  },
  'native-select': {
    group: 'form',
    root: 'native-select',
    parts: ['native-select', 'native-select-option', 'native-select-optgroup']
  },
  'navigation-menu': {
    group: 'navigation',
    parts: prefixed('navigation-menu', [
      'root',
      'list',
      'item',
      'trigger',
      'content',
      'link',
      'indicator'
    ]),
    merged: { NavigationMenuViewport: MergedReason.viewport }
  },
  pagination: {
    group: 'navigation',
    parts: prefixed('pagination', [
      'root',
      'content',
      'item',
      'link',
      'previous',
      'next',
      'ellipsis'
    ])
  },
  popover: {
    group: 'overlay',
    parts: prefixed('popover', ['root', 'trigger', 'content', 'anchor']),
    merged: { PopoverPortal: MergedReason.portal }
  },
  progress: {
    group: 'feedback',
    root: 'progress',
    parts: ['progress'],
    merged: { ProgressIndicator: MergedReason.indicator }
  },
  questionnaire: {
    group: 'conversation',
    parts: prefixed('questionnaire', [
      'root',
      'item',
      'title',
      'description',
      'choices',
      'choice',
      'input',
      'error',
      'progress',
      'actions',
      'previous',
      'next',
      'skip',
      'submit'
    ])
  },
  'radio-group': {
    group: 'form',
    parts: prefixed('radio-group', ['root', 'item']),
    merged: { RadioGroupIndicator: MergedReason.indicator }
  },
  resizable: {
    group: 'layout',
    root: 'resizable-panel-group',
    subpath: 'resizable',
    parts: prefixed('resizable', ['panel-group', 'panel', 'handle']),
    notes: [ShadcnNote.resizableDirection]
  },
  'scroll-area': {
    group: 'layout',
    root: 'scroll-area',
    parts: ['scroll-area'],
    merged: { ScrollBar: MergedReason.scrollbar }
  },
  select: {
    group: 'form',
    parts: prefixed('select', [
      'root',
      'trigger',
      'value',
      'content',
      'group',
      'label',
      'item',
      'separator'
    ]),
    merged: {
      SelectScrollUpButton: MergedReason.selectScroll,
      SelectScrollDownButton: MergedReason.selectScroll
    }
  },
  separator: { group: 'display', root: 'separator', parts: ['separator'] },
  sheet: {
    group: 'overlay',
    parts: prefixed('sheet', [...DIALOG_SUFFIXES, 'close']),
    merged: PORTAL_OVERLAY
  },
  sidebar: {
    group: 'layout',
    root: 'sidebar-provider',
    parts: [
      'sidebar-provider',
      ...prefixed('sidebar', [
        'root',
        'header',
        'footer',
        'content',
        'group',
        'group-label',
        'group-action',
        'group-content',
        'menu',
        'menu-item',
        'menu-button',
        'menu-action',
        'menu-sub',
        'menu-sub-item',
        'menu-sub-button',
        'menu-badge',
        'menu-skeleton',
        'inset',
        'trigger',
        'rail',
        'separator',
        'input'
      ])
    ],
    merged: { useSidebar: MergedReason.hook }
  },
  skeleton: { group: 'feedback', root: 'skeleton', parts: ['skeleton'] },
  slider: { group: 'form', root: 'slider', parts: ['slider'] },
  spinner: { group: 'feedback', root: 'spinner', parts: ['spinner'] },
  switch: { group: 'form', root: 'switch', parts: ['switch'] },
  table: {
    group: 'display',
    parts: prefixed('table', ['root', 'header', 'body', 'footer', 'row', 'head', 'cell', 'caption'])
  },
  tabs: { group: 'disclosure', parts: prefixed('tabs', ['root', 'list', 'trigger', 'content']) },
  textarea: { group: 'form', root: 'textarea', parts: ['textarea'] },
  toast: {
    group: 'feedback',
    root: 'toaster',
    subpath: 'toast',
    parts: ['toaster'],
    effects: ['toast.show', 'toast.dismiss'],
    merged: { toast: MergedReason.toastFunction }
  },
  toggle: { group: 'form', root: 'toggle', parts: ['toggle'] },
  'toggle-group': { group: 'form', parts: prefixed('toggle-group', ['root', 'item']) },
  tooltip: {
    group: 'overlay',
    root: 'tooltip-provider',
    parts: prefixed('tooltip', ['provider', 'root', 'trigger', 'content']),
    merged: { TooltipPortal: MergedReason.portal }
  },
  trace: {
    group: 'conversation',
    parts: prefixed('trace', [
      'root',
      'line',
      'icon',
      'title',
      'description',
      'collapsible',
      'collapsible-trigger',
      'collapsible-content'
    ])
  },
  typography: { group: 'typography', root: 'typeset', parts: ['typeset', 'text'] }
}

/** Expands one table row: a missing root is the first part (or null), missing lists are empty. */
function entryOf(input: IEntryInput): IShadcnComponentEntry {
  /** Parts of the component. */
  const parts = input.parts ?? []
  return Object.freeze({
    group: input.group,
    root: input.root === undefined ? (parts[0] ?? null) : input.root,
    subpath: input.subpath ?? null,
    parts: Object.freeze([...parts]),
    fragments: Object.freeze([...(input.fragments ?? [])]),
    effects: Object.freeze([...(input.effects ?? [])]),
    merged: Object.freeze({ ...input.merged }),
    notes: Object.freeze([...(input.notes ?? [])])
  })
}

/** Builds the frozen component table; linear in the table size. */
function componentTable(): Readonly<Record<ShadcnComponent, IShadcnComponentEntry>> {
  /** Entries by component key. */
  const table: Record<string, IShadcnComponentEntry> = {}
  for (const [key, input] of Object.entries(TABLE)) table[key] = entryOf(input)
  return Object.freeze(table) as Readonly<Record<ShadcnComponent, IShadcnComponentEntry>>
}

/** Component key → its parts, fragments, effects and merged sub-components. */
export const SHADCN_COMPONENTS: Readonly<Record<ShadcnComponent, IShadcnComponentEntry>> =
  componentTable()

/** Component key of every part name; built once, O(1) lookups. */
export const PART_COMPONENT: ReadonlyMap<string, ShadcnComponent> = partComponents()

/** Indexes part names by their component. */
function partComponents(): Map<string, ShadcnComponent> {
  /** Index under construction. */
  const index = new Map<string, ShadcnComponent>()
  for (const [key, entry] of Object.entries(SHADCN_COMPONENTS))
    for (const part of entry.parts) index.set(part, key as ShadcnComponent)
  return index
}
