/**
 * Props and behavior layer emission (`src/emitters/props.ts`, `src/emitters/behavior.ts`): literal,
 * hoisted, `$t` and `$item` props, DataTable columns with custom and template cells, derived ARIA
 * attributes, and `useNodeBehavior` options with dismiss handlers.
 */
import { afterEach, describe, expect, it } from 'vitest'
import {
  createFixtureRoot,
  emitFixture,
  nodeBlock,
  putPage,
  putPart,
  putUnit,
  removeFixtureRoots
} from './helpers/emitters-fixture.ts'

afterEach(() => {
  removeFixtureRoots()
})

/** Nodes exercising each prop value shape. */
const PROP_NODES: readonly Readonly<Record<string, unknown>>[] = [
  {
    id: 'literals',
    part: 'box',
    props: {
      label: 'Hello',
      count: 3,
      flag: false,
      empty: null,
      config: { size: 'lg', tags: ['a'] },
      title: { $t: 'common:title' },
      greeting: { $t: 'common:hi', args: { name: 'Ada' } },
      menu: [{ label: { $t: 'common:open', args: { n: 1 } } }, { label: 'Plain', n: 2, x: null }]
    }
  },
  {
    id: 'table',
    part: 'box',
    props: {
      columns: [
        { key: 'name', title: 'Name' },
        { key: 'status', title: 'Status', cell: 'badge' },
        {
          key: 'owner',
          title: 'Owner',
          template: {
            id: 'owner-tpl',
            part: 'box',
            props: { label: { $item: 'owner' }, row: { $item: true }, size: 'sm' },
            aria: { label: { $item: 'owner' }, hidden: false, current: { $item: true } },
            style: { color: 'red' },
            children: [{ id: 'owner-badge', part: 'badge' }]
          }
        },
        { key: 'bare', template: { id: 'bare-tpl', part: 'badge', style: {} } }
      ]
    }
  },
  {
    id: 'i18n-table',
    part: 'box',
    props: { columns: [{ key: 'name', title: { $t: 'common:name' } }] }
  },
  {
    id: 'list',
    part: 'box',
    template: { rows: { store: 'ui', select: 'rows' } },
    children: [
      { id: 'cell', part: 'box', props: { label: { $item: 'name' }, row: { $item: true } } }
    ]
  }
]

/** Nodes exercising each behavior contract shape. */
const BEHAVIOR_NODES: readonly Readonly<Record<string, unknown>>[] = [
  {
    id: 'dialog',
    part: 'box',
    behavior: {
      role: 'dialog',
      labelledBy: 'dialog-title',
      describedBy: 'dialog-body',
      controls: 'dialog-panel',
      open: true,
      dismiss: true,
      focusTrap: true,
      returnFocus: true,
      onDismiss: { steps: [{ set: { store: 'ui', select: 'reason' }, value: { $event: true } }] }
    }
  },
  {
    id: 'menu',
    part: 'box',
    when: { store: 'ui', select: 'visible' },
    behavior: { role: 'menu', open: { store: 'ui', select: 'open' }, dismiss: { esc: true } }
  },
  {
    id: 'popover',
    part: 'box',
    when: { store: 'ui', select: 'visible' },
    behavior: { open: false, dismiss: { outside: true }, onDismiss: 'close' }
  },
  {
    id: 'sheet',
    part: 'box',
    behavior: { open: { store: 'ui', select: 'open' }, focusTrap: true }
  },
  { id: 'tooltip', part: 'box', behavior: { role: 'tooltip', open: false } },
  { id: 'plain', part: 'box', behavior: { dismiss: false } },
  {
    id: 'rows',
    part: 'box',
    template: { rows: { store: 'ui', select: 'rows' } },
    children: [{ id: 'row-pop', part: 'box', behavior: { onDismiss: 'close' } }]
  }
]

/** Writes the shared parts and units; adds a message catalog when `i18n` is true. */
function putPropUnits(root: string, i18n: boolean): void {
  putPart(root, 'box', 'Box')
  putPart(root, 'badge', 'Badge')
  putUnit(
    root,
    'stores',
    'ui',
    'defineStore',
    `{ initial: 'initial' }`,
    `export const initial = { rows: [], open: false, visible: true, reason: null }`
  )
  putUnit(
    root,
    'effects',
    'close',
    'defineEffect',
    `{ run: 'close', reads: [], writes: [], resources: [] }`,
    `export async function close() {}`
  )
  if (i18n) {
    putUnit(
      root,
      'messages',
      'common',
      'defineMessages',
      `{ defaultLocale: 'en', catalogs: 'catalogs' }`,
      `export const catalogs = { en: { title: 'Title' } }`
    )
  }
}

/** Emits one page holding `nodes` and returns its generated module. */
async function emitNodes(
  nodes: readonly Readonly<Record<string, unknown>>[],
  i18n: boolean
): Promise<string> {
  /** Fixture project root. */
  const root = createFixtureRoot()
  putPropUnits(root, i18n)
  putPage(root, { id: 'p', route: '/p', root: { id: 'root', part: 'box', children: nodes } })
  return (await emitFixture(root)).file('pages/p.tsx')
}

describe('props layer emission', () => {
  it('inlines primitives, hoists static objects and memoizes nested $t values', async () => {
    /** Generated `literals` node. */
    const code = nodeBlock(await emitNodes(PROP_NODES, true), 'literals')
    expect(code).toContain('label={"Hello"}')
    expect(code).toContain('count={3}')
    expect(code).toContain('flag={false}')
    expect(code).toContain('empty={null}')
    expect(code).toContain('config={PROP_literals_config}')
    expect(code).toContain('title={t("common:title")}')
    expect(code).toContain('greeting={t("common:hi", {"name":"Ada"})}')
    expect(code).toContain(
      'const prop_menu = useMemo(() => ([{ "label": t("common:open", {"n":1}) }, { "label": "Plain", "n": 2, "x": null }]), [t])'
    )
    expect(code).toContain('menu={prop_menu}')
  })

  it('hoists the static object prop outside the component', async () => {
    /** Generated page module. */
    const source = await emitNodes(PROP_NODES, true)
    expect(source).toContain('const PROP_literals_config = {"size":"lg","tags":["a"]} as const')
  })

  it('emits DataTable columns with custom cells and memoized template cells', async () => {
    /** Generated page module. */
    const source = await emitNodes(PROP_NODES, true)
    expect(source).toContain(
      'const PROP_table_columns = [{"key":"name","title":"Name"},{"key":"status","title":"Status"},{"key":"owner","title":"Owner"},{"key":"bare"}] as const'
    )
    expect(source).toContain('/** template "owner-tpl" · column 2 of "table" */')
    expect(source).toContain(
      'return <Part_box label={item["owner"] as any} row={item as any} size={"sm"} attrs={{ \'aria-label\': item["owner"], \'aria-hidden\': false, \'aria-current\': item }} style={{"color":"red"}}><Part_badge /></Part_box>'
    )
    expect(source).toContain('(a, b) => a.row === b.row && a.value === b.value)')
    expect(source).toContain('return <Part_badge />')
    expect(source).toContain(
      'const CELLS_table: Readonly<Record<number, ICellComponent>> = { 1: Part_badge, 2: Cell_table_2, 3: Cell_table_3 }'
    )
    expect(source).toMatch(/import \{[^}]*type ICellRenderProps[^}]*\} from '@migaia\/part-host'/)
    /** Generated `table` node. */
    const code = nodeBlock(source, 'table')
    expect(code).toContain('columns={PROP_table_columns}')
    expect(code).toContain('cells={CELLS_table}')
  })

  it('memoizes translated column titles instead of hoisting them', async () => {
    /** Generated `i18n-table` node. */
    const code = nodeBlock(await emitNodes(PROP_NODES, true), 'i18n-table')
    expect(code).toContain(
      'const prop_columns = useMemo(() => ([{ "key": "name", "title": t("common:name") }]), [t])'
    )
    expect(code).toContain('columns={prop_columns}')
    expect(code).not.toContain('cells=')
  })

  it('reads template item fields for $item props', async () => {
    /** Generated `cell` node rendered per row. */
    const code = nodeBlock(await emitNodes(PROP_NODES, true), 'cell')
    expect(code).toContain('label={(item as any)?.["name"] as any}')
    expect(code).toContain('row={item as any}')
  })
})

describe('behavior layer emission', () => {
  it('derives dialog ARIA and wires every runtime behavior option with a dismiss chain', async () => {
    /** Generated page module. */
    const source = await emitNodes(BEHAVIOR_NODES, true)
    expect(source).toContain(
      'const ATTRS_dialog = { "role": "dialog", "aria-modal": true, "aria-labelledby": "dialog-title", "aria-describedby": "dialog-body", "aria-controls": "dialog-panel", "aria-expanded": true } as const'
    )
    /** Generated `dialog` node. */
    const code = nodeBlock(source, 'dialog')
    expect(code).toContain(
      "const onBehaviorDismiss = useCallback(async (detail?: unknown) => { try { store_ui.setField('reason', detail) } catch (__unhandled) { reportAppError(__unhandled, i18n) } }, [])"
    )
    expect(code).toContain(
      'useNodeBehavior(obsRef, { id: "dialog", open: true, escDismiss: true, outsideDismiss: true, focusTrap: true, returnFocus: true, onDismiss: onBehaviorDismiss })'
    )
  })

  it('combines the node condition with a bound open state', async () => {
    /** Generated `menu` node. */
    const code = nodeBlock(await emitNodes(BEHAVIOR_NODES, true), 'menu')
    expect(code).toContain(
      'const attrs = useMemo(() => ({ "role": "menu", "aria-expanded": attr_aria_expanded }), [attr_aria_expanded])'
    )
    expect(code).toContain('const behaviorOpen = Boolean(useSelect(store_ui, sel_ui_open))')
    expect(code).toContain(
      'useNodeBehavior(obsRef, { id: "menu", open: (cond_0 && behaviorOpen), escDismiss: true, outsideDismiss: false, focusTrap: false, returnFocus: false })'
    )
  })

  it('combines the node condition with a literal open state and an effect dismiss', async () => {
    /** Generated `popover` node. */
    const code = nodeBlock(await emitNodes(BEHAVIOR_NODES, true), 'popover')
    expect(code).toContain('async (detail?: unknown) => { try { await run_close(detail) }')
    expect(code).toMatch(/open: \(.+ && false\), escDismiss: false, outsideDismiss: true/)
    expect(code).toContain('onDismiss: onBehaviorDismiss')
  })

  it('uses a bound open state alone when the node has no condition', async () => {
    /** Generated `sheet` node. */
    const code = nodeBlock(await emitNodes(BEHAVIOR_NODES, true), 'sheet')
    expect(code).toContain('open: behaviorOpen, escDismiss: false')
    expect(code).toContain('focusTrap: true')
    expect(code).not.toContain('onBehaviorDismiss')
  })

  it('emits only ARIA attributes when no runtime behavior is configured', async () => {
    /** Generated page module. */
    const source = await emitNodes(BEHAVIOR_NODES, true)
    /** Generated `tooltip` node. */
    const tooltip = nodeBlock(source, 'tooltip')
    expect(source).toContain(
      'const ATTRS_tooltip = { "role": "tooltip", "aria-expanded": false } as const'
    )
    expect(tooltip).not.toContain('useNodeBehavior')
    expect(nodeBlock(source, 'plain')).not.toContain('useNodeBehavior')
  })

  it('reports dismiss errors without i18n and adds row values to template dependencies', async () => {
    /** Generated `row-pop` node without message catalogs. */
    const code = nodeBlock(await emitNodes(BEHAVIOR_NODES, false), 'row-pop')
    expect(code).toContain('reportAppError(__unhandled) } }, [item, itemIndex])')
    expect(code).toContain('open: true, escDismiss: false, outsideDismiss: false')
  })
})
