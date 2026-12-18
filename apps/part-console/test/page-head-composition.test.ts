/**
 * Console page heads are composed in metadata from shadcn parts: a `ts-page-head` row stack whose
 * first child is a column holding a level-1 `shadcn:heading` and, when present, a `shadcn:text`
 * subtitle styled by `ts-page-sub`. Actions sit in a trailing `ts-actions` stack. Empty states and
 * alerts follow the same rule: `ts-empty` and `ts-alert` stacks of heading and text parts.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/** Console metadata folders that hold page and fragment node trees. */
const NODE_DIRS = ['../metadata/pages', '../metadata/fragments'].map((dir) =>
  resolve(fileURLToPath(new URL(dir, import.meta.url)))
)

/** Loose metadata node shape read from page JSON. */
type IPageNode = {
  readonly id?: string
  readonly part?: string
  readonly className?: string
  readonly aria?: Readonly<Record<string, unknown>>
  readonly data?: Readonly<Record<string, unknown>>
  readonly bind?: Readonly<Record<string, unknown>>
  readonly template?: Readonly<Record<string, unknown>>
  readonly when?: unknown
  readonly on?: Readonly<Record<string, unknown>>
  readonly props?: Readonly<Record<string, unknown>>
  readonly children?: readonly IPageNode[]
}

/** Collects every node with `className` `cls` below `node` into `out`. */
function collectPageHeads(node: unknown, out: IPageNode[], cls = 'ts-page-head'): void {
  if (Array.isArray(node)) {
    for (const item of node) collectPageHeads(item, out, cls)
    return
  }
  if (node === null || typeof node !== 'object') return
  if ((node as IPageNode).className?.split(' ')[0] === cls) out.push(node as IPageNode)
  for (const value of Object.values(node)) collectPageHeads(value, out, cls)
}

/** Collects every node of part `part` below `node` into `out`. */
function collectByPart(node: unknown, out: IPageNode[], part: string): void {
  if (Array.isArray(node)) {
    for (const item of node) collectByPart(item, out, part)
    return
  }
  if (node === null || typeof node !== 'object') return
  if ((node as IPageNode).part === part) out.push(node as IPageNode)
  for (const value of Object.values(node)) collectByPart(value, out, part)
}

/** Classes that change weight or overflow only, so the container still sets size and colour. */
const MODIFIER_CLASSES = new Set(['', 'font-bold', 'font-medium', 'truncate'])

/** Theme containers that set font size or colour for the text they hold. */
const TYPESET_CONTAINERS = new Set([
  'ts-alert',
  'ts-btn',
  'ts-card-foot',
  'ts-preset',
  'ts-search',
  'ts-table',
  'ts-tag',
  'ts-toast'
])

/**
 * Collects into `out` the ids of `shadcn:text` nodes below `node` whose nearest `ts-` ancestor sets
 * type (`container`) and which carry only modifier classes and no size, yet keep the default text
 * variant.
 */
function collectForcedText(node: unknown, container: string | undefined, out: string[]): void {
  if (Array.isArray(node)) {
    for (const item of node) collectForcedText(item, container, out)
    return
  }
  if (node === null || typeof node !== 'object') return
  /** Node read as page metadata. */
  const page = node as IPageNode
  /** Class tokens of this node. */
  const classes = (page.className ?? '').split(' ')
  if (
    page.part === 'shadcn:text' &&
    container !== undefined &&
    TYPESET_CONTAINERS.has(container) &&
    classes.every((cls) => MODIFIER_CLASSES.has(cls)) &&
    page.props?.size === undefined &&
    page.props?.variant !== 'inherit'
  ) {
    out.push(String(page.id))
  }
  /** First `ts-` class of this node, which becomes the nearest container of its children. */
  const own = page.part === undefined ? undefined : classes.find((cls) => cls.startsWith('ts-'))
  for (const value of Object.values(node)) collectForcedText(value, own ?? container, out)
}

/** Every node of part `part` across the console pages and fragments. */
function nodesOfPart(part: string): IPageNode[] {
  /** Collected nodes. */
  const nodes: IPageNode[] = []
  for (const dir of NODE_DIRS) {
    for (const file of readdirSync(dir)) {
      if (file.endsWith('.json')) {
        collectByPart(JSON.parse(readFileSync(resolve(dir, file), 'utf8')), nodes, part)
      }
    }
  }
  return nodes
}

/** Every node across the console pages and fragments whose first class is `cls`. */
function pageHeads(cls = 'ts-page-head'): IPageNode[] {
  /** Collected heads. */
  const heads: IPageNode[] = []
  for (const dir of NODE_DIRS) {
    for (const file of readdirSync(dir)) {
      if (file.endsWith('.json')) {
        collectPageHeads(JSON.parse(readFileSync(resolve(dir, file), 'utf8')), heads, cls)
      }
    }
  }
  return heads
}

/** Describes one head as part ids and classes, so a mismatch names the offending node. */
function describeHead(head: IPageNode): unknown {
  /** Title column. */
  const column = head.children?.[0]
  return {
    id: head.id,
    part: head.part,
    column: column?.part,
    title: [column?.children?.[0]?.part, column?.children?.[0]?.props?.level],
    subtitle: column?.children?.slice(1).map((child) => [child.part, child.className])
  }
}

describe('console page heads, empty states and alerts', () => {
  it('compose a level-1 heading and a ts-page-sub subtitle in a stack', () => {
    /** Heads found in metadata. */
    const heads = pageHeads()
    expect(heads.length).toBeGreaterThanOrEqual(20)
    for (const head of heads) {
      expect(describeHead(head)).toEqual({
        id: head.id,
        part: 'shadcn:stack',
        column: 'shadcn:stack',
        title: ['shadcn:heading', '1'],
        subtitle: (head.children?.[0]?.children ?? [])
          .slice(1)
          .map(() => ['shadcn:text', 'ts-page-sub'])
      })
    }
  })

  it('compose empty states from a level-3 heading, a ts-empty-desc text and actions', () => {
    /** Empty states found in metadata. */
    const empties = pageHeads('ts-empty')
    expect(empties.length).toBeGreaterThanOrEqual(18)
    for (const empty of empties) {
      expect([
        empty.id,
        empty.part,
        empty.children?.[0]?.part,
        empty.children?.[0]?.props?.level
      ]).toEqual([empty.id, 'shadcn:stack', 'shadcn:heading', '3'])
      expect(empty.children?.slice(1).map((child) => child.className)).toEqual(
        (empty.children ?? [])
          .slice(1)
          .map((child) => (child.part === 'shadcn:text' ? 'ts-empty-desc' : 'ts-empty-act'))
      )
    }
  })

  it('compose alerts as a row of a ts-alert-lead text and a message text, announced by tone', () => {
    /** Alerts found in metadata. */
    const alerts = pageHeads('ts-alert')
    expect(alerts.length).toBeGreaterThanOrEqual(6)
    for (const alert of alerts) {
      expect([
        alert.id,
        alert.part,
        alert.aria?.role,
        alert.children?.map((child) => [child.part, child.className])
      ]).toEqual([
        alert.id,
        'shadcn:stack',
        // A neutral note is a polite status; every other tone interrupts as an alert.
        (alert.className ?? '').includes('ts-alert-info') ? 'status' : 'alert',
        [
          ['shadcn:text', 'ts-alert-lead'],
          ['shadcn:text', undefined]
        ]
      ])
    }
  })

  it('compose settings sections from an intro column and a body column', () => {
    /** Settings sections found in metadata. */
    const sections = pageHeads('ts-set-sec')
    expect(sections.length).toBeGreaterThanOrEqual(12)
    for (const section of sections) {
      /** Intro column. */
      const intro = section.children?.[0]
      expect([
        section.id,
        section.part,
        section.children?.map((child) => child.part),
        intro?.children?.[0]?.part,
        intro?.children?.[0]?.props?.level,
        intro?.children?.slice(1).map((child) => [child.part, child.className])
      ]).toEqual([
        section.id,
        'shadcn:stack',
        ['shadcn:stack', 'shadcn:stack'],
        'shadcn:heading',
        '3',
        (intro?.children ?? []).slice(1).map(() => ['shadcn:text', 'ts-set-desc'])
      ])
    }
  })

  it('compose compact radio choices from a template of radio cards', () => {
    /** Compact radio groups found in metadata, the value pickers that replaced segmented rows. */
    const groups = nodesOfPart('shadcn:radio-group').filter((node) =>
      String(node.className ?? '').includes('ts-choices-compact')
    )
    expect(groups.length).toBeGreaterThanOrEqual(10)
    for (const group of groups) {
      expect([
        group.id,
        group.template?.itemKey,
        group.template?.rows !== undefined,
        group.children?.map((child) => [child.part, child.className, child.props?.value])
      ]).toEqual([group.id, 'id', true, [['shadcn:radio-card', 'ts-choice', { $item: 'id' }]]])
    }
  })

  it('compose data tables from table parts with one cell per header', () => {
    /** Tables found in metadata. */
    const tables = pageHeads('ts-table')
    expect(tables.length).toBeGreaterThanOrEqual(13)
    for (const table of tables) {
      /** Header row cells. */
      const heads = table.children?.[0]?.children?.[0]?.children ?? []
      /** Body node holding the row template. */
      const body = table.children?.[1]
      /** Template row cells. */
      const cells = body?.children?.[0]?.children ?? []
      expect([
        table.id,
        table.part,
        heads.map((head) => [head.part, head.when]),
        body?.template?.rows !== undefined,
        cells.map((cell) => [cell.part, cell.when])
      ]).toEqual([
        table.id,
        'shadcn:table',
        heads.map((head) => ['shadcn:table-head', head.when]),
        true,
        heads.map((head) => ['shadcn:table-cell', head.when])
      ])
      expect(
        cells
          .filter((cell) => cell.children === undefined)
          .map((cell) => [cell.id, cell.props?.placeholder])
      ).toEqual(cells.filter((cell) => cell.children === undefined).map((cell) => [cell.id, '—']))
    }
  })

  it('compose dialogs from shadcn dialog parts with a ts-dialog header, a description and a body', () => {
    /** Dialogs found in metadata. */
    const dialogs = nodesOfPart('shadcn:dialog')
    expect(dialogs.length).toBeGreaterThanOrEqual(19)
    for (const dialog of dialogs) {
      /** Dialog panel. */
      const content = dialog.children?.[0]
      /** Header holding the title and optional description. */
      const header = content?.children?.[0]
      expect([
        dialog.id,
        dialog.on?.openChange !== undefined,
        content?.part,
        // A dialog may widen itself with utilities after the shared class.
        content?.className?.split(' ')[0],
        content?.children?.map((child) => [child.part, child.className]),
        header?.children?.[0]?.part,
        header?.children?.slice(1).map((child) => child.part)
      ]).toEqual([
        dialog.id,
        true,
        'shadcn:dialog-content',
        'ts-dialog',
        [
          ['shadcn:dialog-header', 'ts-dialog-h'],
          ['shadcn:stack', 'ts-dialog-b']
        ],
        'shadcn:dialog-title',
        ['shadcn:dialog-description']
      ])
    }
  })

  it('compose stat strips as a ts-stats stack templated into ts-stat label and value texts', () => {
    /** Stat strips found in metadata. */
    const strips = pageHeads('ts-stats')
    expect(strips.length).toBeGreaterThanOrEqual(1)
    for (const strip of strips) {
      /** Templated stat cell. */
      const stat = strip.children?.[0]
      expect([
        strip.part,
        strip.template?.rows !== undefined,
        strip.template?.itemKey,
        stat?.className,
        stat?.children?.map((child) => [child.part, child.className])
      ]).toEqual([
        'shadcn:stack',
        true,
        'id',
        'ts-stat',
        [
          ['shadcn:text', 'ts-k'],
          ['shadcn:text', 'ts-v ts-num']
        ]
      ])
    }
  })

  it('compose activity timelines as a ts-timeline list with tone dots and an empty text', () => {
    /** Timeline panels found in metadata. */
    const panels = pageHeads('ts-panel').filter((panel) =>
      panel.children?.some((child) => child.className === 'ts-timeline')
    )
    expect(panels.length).toBeGreaterThanOrEqual(2)
    for (const panel of panels) {
      /** List stack and empty text. */
      const [list, empty] = panel.children ?? []
      /** Templated list item. */
      const item = list?.children?.[0]
      expect([
        list?.aria?.role,
        list?.template?.itemKey,
        item?.aria?.role,
        item?.children?.[0]?.className,
        item?.children?.[0]?.data,
        item?.children?.[1]?.children?.map((child) => child.className),
        (empty?.when as { $not?: unknown } | undefined)?.$not,
        empty?.part
      ]).toEqual([
        'list',
        'id',
        'listitem',
        'ts-dot',
        { tone: { $item: 'tone' } },
        ['ts-t', 'ts-when'],
        list?.when,
        'shadcn:text'
      ])
    }
  })

  it('compose delivery pipelines as a titled ts-panel of live-flagged ts-pipe steps', () => {
    /** Pipeline panels found in metadata. */
    const panels = pageHeads('ts-panel').filter((panel) =>
      panel.children?.some((child) => child.className === 'ts-pipeline')
    )
    expect(panels.length).toBeGreaterThanOrEqual(1)
    for (const panel of panels) {
      /** Title heading and step list. */
      const [title, list] = panel.children ?? []
      /** Templated step. */
      const step = list?.children?.[0]
      expect([
        title?.part,
        title?.className,
        list?.template?.itemKey,
        step?.className,
        step?.data,
        step?.children?.[0]?.className,
        step?.children?.[0]?.aria,
        step?.children?.[1]?.children?.map((child) => child.className)
      ]).toEqual([
        'shadcn:heading',
        'ts-sec-title',
        'id',
        'ts-pipe',
        { live: { $item: 'live' } },
        'ts-pt',
        { hidden: 'true' },
        ['ts-title', 'ts-sub']
      ])
    }
  })

  it('compose danger zones as danger settings sections with a trailing action row', () => {
    /** Danger sections found in metadata. */
    const zones = pageHeads('ts-set-sec').filter(
      (zone) => zone.className === 'ts-set-sec ts-set-sec-danger'
    )
    expect(zones.length).toBeGreaterThanOrEqual(2)
    for (const zone of zones) {
      /** Section body holding the action row. */
      const body = zone.children?.[1]
      expect([
        zone.children?.[0]?.children?.map((child) => child.part),
        body?.children?.[0]?.props?.direction,
        body?.children?.[0]?.props?.justify
      ]).toEqual([['shadcn:heading', 'shadcn:text'], 'row', 'end'])
    }
  })

  it('compose the search trigger as a ts-search button of icon, placeholder and shortcut', () => {
    /** Search triggers found in metadata. */
    const triggers = pageHeads('ts-search')
    expect(triggers.length).toBe(1)
    /** The shell search trigger. */
    const trigger = triggers[0]
    expect([
      trigger?.part,
      trigger?.on?.press !== undefined,
      trigger?.children?.map((child) => [child.part, child.className])
    ]).toEqual([
      'shadcn:button',
      true,
      [
        ['shadcn:icon', 'size-3.5'],
        ['shadcn:text', 'truncate'],
        ['shadcn:kbd', 'ts-kbd']
      ]
    ])
    expect(trigger?.children?.[2]?.props?.keys).toEqual({ $t: 'console:nav.commandShortcut' })
  })

  it('compose the breadcrumb trail from templated separators, crumb links and a page crumb', () => {
    /** Breadcrumb trails found in metadata. */
    const trails = nodesOfPart('shadcn:breadcrumb')
    expect(trails.length).toBeGreaterThanOrEqual(1)
    for (const trail of trails) {
      expect([
        trail.className,
        trail.template?.itemKey,
        trail.children?.map((child) => [child.part, child.className, child.when])
      ]).toEqual([
        'ts-crumbs',
        'id',
        [
          ['shadcn:breadcrumb-separator', 'ts-link', undefined],
          ['shadcn:breadcrumb-link', undefined, { $item: 'href' }],
          ['shadcn:breadcrumb-page', undefined, { $not: { $item: 'href' } }]
        ]
      ])
      /** Followable crumb. */
      const link = trail.children?.[1]
      expect([link?.props?.href, link?.props?.current, link?.on?.navigate !== undefined]).toEqual([
        { $item: 'href' },
        { $item: 'current' },
        true
      ])
    }
  })

  it('compose the preset picker as a radio group of templated radio cards', () => {
    /** Preset pickers found in metadata. */
    const pickers = pageHeads('ts-presets')
    expect(pickers.length).toBeGreaterThanOrEqual(1)
    for (const picker of pickers) {
      /** Templated card. */
      const card = picker.children?.[0]
      expect([
        picker.part,
        picker.props?.orientation,
        // Bound to a store, or to a form field the form engine reads and writes.
        picker.bind?.value !== undefined || (picker as { field?: unknown }).field !== undefined,
        picker.on?.change !== undefined || (picker as { field?: unknown }).field !== undefined,
        picker.template?.itemKey,
        card?.part,
        card?.className,
        card?.props?.value,
        card?.props?.disabled,
        card?.children?.map((child) => [child.part, child.className, child.props?.text])
      ]).toEqual([
        'shadcn:radio-group',
        'horizontal',
        true,
        true,
        'id',
        'shadcn:radio-card',
        'ts-preset',
        { $item: 'id' },
        { $item: 'disabled' },
        [
          ['shadcn:text', 'font-bold', { $item: 'title' }],
          ['shadcn:text', 'ts-preset-desc', { $item: 'description' }]
        ]
      ])
    }
  })

  it('compose the toast stack as a templated stack of toned shadcn toasts with a close', () => {
    /** Toast stacks found in metadata. */
    const stacks = pageHeads('ts-toast-stack')
    expect(stacks.length).toBe(1)
    /** The shell toast stack. */
    const stack = stacks[0]
    /** Templated toast. */
    const toast = stack?.children?.[0]
    /** Toast dismiss steps. */
    const steps = (toast?.on?.dismiss as { steps?: readonly Record<string, unknown>[] } | undefined)
      ?.steps
    expect([
      stack?.part,
      stack?.template?.itemKey,
      toast?.part,
      toast?.className,
      toast?.data,
      toast?.props?.duration,
      steps?.[0]?.effect,
      (steps?.[0]?.args as Record<string, unknown> | undefined)?.value,
      toast?.children?.map((child) => [child.part, child.className])
    ]).toEqual([
      'shadcn:stack',
      'id',
      'shadcn:toast',
      'ts-toast',
      { tone: { $item: 'tone' } },
      { $item: 'durationMs' },
      'dismiss-toast',
      { $item: 'id' },
      [
        ['shadcn:stack', 'ts-dot'],
        ['shadcn:stack', 'min-w-0 flex-1'],
        ['shadcn:toast-close', 'ts-toast-close']
      ]
    ])
    expect(toast?.children?.[2]?.props?.ariaLabel).toEqual({ $t: 'console:nav.dismissToast' })
  })

  it('compose the token table from table parts with copyable names and colour swatches', () => {
    /** The materials token table. */
    const table = nodesOfPart('shadcn:table').find((node) => node.id === 'materials-token-swatches')
    /** Templated row cells. */
    const cells = table?.children?.[1]?.children?.[0]?.children ?? []
    /** Name cell content. */
    const name = cells[0]?.children?.[0]
    expect([
      table?.children?.[1]?.template?.itemKey,
      cells.map((cell) => cell.part),
      name?.data,
      name?.props?.gap,
      name?.children?.map((child) => [child.part, child.when]),
      cells.slice(1).map((cell) => cell.children?.[0]?.children?.map((child) => child.part))
    ]).toEqual([
      'name',
      ['shadcn:table-cell', 'shadcn:table-cell', 'shadcn:table-cell'],
      { labelled: { $item: 'labelled' } },
      '2px',
      [
        ['shadcn:text', { $item: 'labelled' }],
        ['shadcn:button', undefined]
      ],
      [
        ['shadcn:swatch', 'shadcn:text'],
        ['shadcn:swatch', 'shadcn:text']
      ]
    ])
  })

  it('compose the message matrix from table parts with the Chinese column behind a flag', () => {
    /** The materials message table. */
    const table = nodesOfPart('shadcn:table').find((node) => node.id === 'materials-message-matrix')
    /** Header cells. */
    const heads = table?.children?.[0]?.children?.[0]?.children ?? []
    /** Templated row cells. */
    const cells = table?.children?.[1]?.children?.[0]?.children ?? []
    /** Chinese column flag. */
    const flag = { derive: 'materials-tokens-view', select: 'messageMatrixShowZh' }
    expect([
      table?.children?.[1]?.template?.itemKey,
      heads.map((head) => head.when),
      cells.map((cell) => cell.when)
    ]).toEqual(['key', [undefined, flag, undefined], [undefined, flag, undefined]])
  })

  it('compose integration cards from stack, heading and text parts', () => {
    /** The templated integration card. */
    const card = nodesOfPart('shadcn:stack').find(
      (node) => node.id === 'materials-integration-card'
    )
    /** Card head row. */
    const head = card?.children?.[0]
    expect([
      [card?.className, card?.aria, card?.children?.map((child) => child.className)],
      head?.children?.[0]?.children?.map((child) => [child.part, child.className, child.props]),
      head?.children?.[1]?.children?.map((child) => [child.part, child.data])
    ]).toEqual([
      ['ts-card', { role: 'article' }, ['ts-card-head', 'ts-card-foot']],
      [
        ['shadcn:heading', 'truncate', { level: '3', text: { $item: 'name' } }],
        ['shadcn:text', 'ts-mono', { text: { $item: 'meta' } }]
      ],
      [
        ['shadcn:stack', { tone: { $item: 'statusTone' } }],
        ['shadcn:text', undefined]
      ]
    ])
  })

  it('compose the map toolbar as a row holding one search input', () => {
    /** The project map toolbar. */
    const toolbar = nodesOfPart('shadcn:stack').find((node) => node.id === 'project-graph-toolbar')
    /** The search input. */
    const search = toolbar?.children?.[0]
    expect([
      toolbar?.className,
      toolbar?.props,
      toolbar?.children?.length,
      search?.part,
      search?.className,
      search?.aria,
      search?.props,
      search?.bind,
      search?.on
    ]).toEqual([
      'ts-toolbar',
      { direction: 'row', align: 'center' },
      1,
      'shadcn:input',
      'ts-input',
      { label: { $t: 'console:map.searchPlaceholder' } },
      { type: 'search', placeholder: { $t: 'console:map.searchPlaceholder' } },
      { value: { store: 'ui', select: 'mapSearch' } },
      {
        change: { steps: [{ set: { store: 'ui', select: 'mapSearch' }, value: { $event: true } }] }
      }
    ])
  })

  it('let modifier-only text inside a ts container take the container type', () => {
    /** Texts that would force their own size and colour inside a styled container. */
    const offenders: string[] = []
    for (const dir of NODE_DIRS) {
      for (const file of readdirSync(dir)) {
        if (file.endsWith('.json')) {
          collectForcedText(
            JSON.parse(readFileSync(resolve(dir, file), 'utf8')),
            undefined,
            offenders
          )
        }
      }
    }
    expect(offenders).toEqual([])
  })

  it('compose the rail from a brand row and a tenant switch button', () => {
    /** The shell rail. */
    const rail = nodesOfPart('shadcn:stack').find((node) => node.id === 'shell-rail-tree')
    /** Brand row and tenant wrapper. */
    const [brand, tenant] = rail?.children ?? []
    /** Tenant switch button. */
    const button = tenant?.children?.[0]
    /** Avatar, meta column and chevrons. */
    const [avatar, meta, chevrons] = button?.children ?? []
    expect([
      [rail?.className, rail?.aria, (rail as { style?: unknown } | undefined)?.style],
      [
        brand?.className,
        brand?.children?.map((child) => [child.part, child.className, child.props])
      ],
      [tenant?.className, button?.part, button?.className, button?.aria, button?.on],
      [avatar?.className, avatar?.children?.[0]?.bind],
      [meta?.className, meta?.children?.map((child) => [child.className, child.bind])],
      [chevrons?.part, chevrons?.props]
    ]).toEqual([
      [
        'ts-rail ts-rail-compact !overflow-visible z-10',
        { role: 'complementary', label: { $t: 'console:nav.railAria' } },
        undefined
      ],
      [
        'ts-brand',
        [
          ['shadcn:mark', undefined, { size: 20 }],
          [
            'shadcn:text',
            'ts-brand-title',
            { variant: 'inherit', text: { $t: 'console:app.brand' } }
          ]
        ]
      ],
      [
        'ts-tenant-wrap relative',
        'shadcn:button',
        'ts-tenant-switch h-auto',
        { haspopup: 'menu', expanded: { store: 'ui', select: 'tenantMenuOpen' } },
        { press: { steps: [{ effect: 'toggle-tenant-menu' }] } }
      ],
      ['ts-avatar', { text: { derive: 'shell-nav-view', select: 'railTenantAvatar' } }],
      [
        'ts-meta',
        [
          [
            'truncate font-medium',
            { text: { derive: 'shell-nav-view', select: 'workspaceSwitcherTitle' } }
          ],
          ['ts-meta-sub', { text: { derive: 'shell-nav-view', select: 'workspaceSwitcherMeta' } }]
        ]
      ],
      ['shadcn:icon', { name: 'chevrons' }]
    ])
  })
})
