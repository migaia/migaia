/**
 * Node layer emission for conditions, list templates and attributes (`src/emitters/condition.ts`,
 * `template.ts`, `attrs.ts`), plus theme stylesheet compilation (`src/emitters/theme.ts`).
 */
import { afterEach, describe, expect, it } from 'vitest'
import type { IProject } from '@migaia/part-host'
import { emitThemesCss, hasThemeUnits } from '../src/emitters/theme.ts'
import {
  createFixtureRoot,
  emitFixture,
  nodeBlock,
  put,
  putPage,
  putPart,
  putUnit,
  removeFixtureRoots
} from './helpers/emitters-fixture.ts'

afterEach(() => {
  removeFixtureRoots()
})

/** Nodes exercising `when` conditions. */
const CONDITION_NODES: readonly Readonly<Record<string, unknown>>[] = [
  { id: 'negated', part: 'box', when: { $not: { store: 'ui', select: 'hidden' } } },
  {
    id: 'compound',
    part: 'box',
    when: {
      $and: [
        { $or: [{ $eq: [{ store: 'ui', select: 'mode' }, 'a'] }, { $ne: [1, 2] }] },
        { $event: true }
      ]
    }
  },
  {
    id: 'rows',
    part: 'box',
    template: { rows: { store: 'ui', select: 'items' } },
    children: [
      { id: 'row-whole', part: 'box', when: { $item: true } },
      { id: 'row-field', part: 'box', when: { $item: 'visible' } },
      { id: 'row-eq', part: 'box', when: { $eq: [{ $item: 'kind' }, { $item: true }] } }
    ]
  }
]

/** Nodes exercising list template rendering variants. */
const TEMPLATE_NODES: readonly Readonly<Record<string, unknown>>[] = [
  {
    id: 'keyed-sub',
    part: 'box',
    template: { rows: { store: 'ui', select: 'items' }, itemKey: 'id', rowSubscribe: true },
    children: [
      { id: 'ks-a', part: 'box' },
      { id: 'ks-b', part: 'box' }
    ]
  },
  {
    id: 'keyed-virtual',
    part: 'box',
    template: {
      rows: { store: 'ui', select: 'items' },
      itemKey: 'id',
      rowSubscribe: true,
      virtual: { itemHeight: 32, overscan: 4, height: 300 }
    },
    children: [{ id: 'kv-a', part: 'box' }]
  },
  {
    id: 'virtual-many',
    part: 'box',
    template: {
      rows: { store: 'ui', select: 'items' },
      itemKey: 'id',
      virtual: { itemHeight: 20 }
    },
    children: [
      { id: 'vm-a', part: 'box' },
      { id: 'vm-b', part: 'box' }
    ]
  },
  {
    id: 'virtual-one',
    part: 'box',
    template: {
      rows: { store: 'ui', select: 'items' },
      virtual: { itemHeight: 20, overscan: 2, height: 100 }
    },
    children: [{ id: 'vo-a', part: 'box' }]
  },
  {
    id: 'virtual-empty',
    part: 'box',
    template: { rows: { store: 'ui', select: 'items' }, virtual: { itemHeight: 20 } }
  },
  {
    id: 'plain-many',
    part: 'box',
    template: { rows: { store: 'ui', select: 'items' } },
    children: [
      { id: 'pm-a', part: 'box' },
      { id: 'pm-b', part: 'box' }
    ]
  },
  { id: 'plain-empty', part: 'box', template: { rows: { store: 'ui', select: 'items' } } }
]

/** Nodes exercising the attributes layer. */
const ATTR_NODES: readonly Readonly<Record<string, unknown>>[] = [
  {
    id: 'static-attrs',
    part: 'box',
    attrs: { dir: 'ltr' },
    tabIndex: 0,
    aria: { role: 'region', label: 'Static' },
    data: { kind: 'static' },
    className: ' card ',
    style: { color: 'red', x: 4, accent: 'blue' }
  },
  {
    id: 'dynamic-attrs',
    part: 'box',
    aria: { label: { $t: 'common:hi', args: { n: 2 } }, busy: { store: 'ui', select: 'busy' } }
  },
  {
    id: 'item-rows',
    part: 'box',
    template: { rows: { store: 'ui', select: 'items' } },
    children: [
      { id: 'item-attrs', part: 'box', data: { id: { $item: 'id' }, row: { $item: true } } }
    ]
  },
  {
    id: 'stated',
    part: 'box',
    className: 'base',
    states: { hover: { className: ' hovered ' }, focus: { className: '' } },
    aria: { label: 'Stated' }
  },
  { id: 'unstated', part: 'box', states: { hover: { className: '  ' } } },
  {
    id: 'bound-class',
    part: 'box',
    className: 'extra',
    bind: { className: { store: 'ui', select: 'cls' } }
  },
  { id: 'only-bound-class', part: 'box', bind: { className: { store: 'ui', select: 'cls' } } },
  { id: 'prop-class', part: 'box', className: 'extra', props: { className: 'from-prop' } },
  { id: 'guarded', part: 'box', boundary: { fallbackText: 'Broken' } },
  { id: 'guarded-plain', part: 'box', boundary: {} }
]

/** Emits a page holding `nodes` and returns its generated module. */
async function emitNodes(
  nodes: readonly Readonly<Record<string, unknown>>[],
  dev = false
): Promise<string> {
  /** Fixture project root. */
  const root = createFixtureRoot()
  put(
    root,
    'parts/box/index.tsx',
    `import { definePart } from '@migaia/part-host'
export default definePart({ component: 'Box', props: {}, events: [], container: true, styleHooks: { accent: { type: 'color' } } })
export function Box(props: any) { return props.children ?? null }
`
  )
  putPart(root, 'other', 'Other')
  putUnit(
    root,
    'stores',
    'ui',
    'defineStore',
    `{ initial: 'initial' }`,
    `export const initial = { hidden: false, mode: 'a', items: [], busy: false, cls: 'x' }`
  )
  putUnit(
    root,
    'messages',
    'common',
    'defineMessages',
    `{ defaultLocale: 'en', catalogs: 'catalogs' }`,
    `export const catalogs = { en: { hi: 'Hi' } }`
  )
  putPage(root, { id: 'p', route: '/p', root: { id: 'root', part: 'box', children: nodes } })
  return (await emitFixture(root, { dev })).file('pages/p.tsx')
}

describe('condition layer emission', () => {
  it('lifts bindings before hooks and returns null without double negation', async () => {
    /** Generated page module. */
    const source = await emitNodes(CONDITION_NODES)
    /** Generated `negated` node. */
    const negated = nodeBlock(source, 'negated')
    expect(negated).toMatch(/const cond_0 = .+/)
    expect(negated).toContain('if ((cond_0)) return null')
    /** Generated `compound` node. */
    const compound = nodeBlock(source, 'compound')
    expect(compound).toContain('if (!((((cond_0 === "a") || (1 !== 2)) && false))) return null')
  })

  it('reads template items in conditions', async () => {
    /** Generated page module. */
    const source = await emitNodes(CONDITION_NODES)
    expect(nodeBlock(source, 'row-whole')).toContain('if (!(item)) return null')
    expect(nodeBlock(source, 'row-field')).toContain(
      'if (!((item as any)?.["visible"])) return null'
    )
    expect(nodeBlock(source, 'row-eq')).toContain(
      'if (!(((item as any)?.["kind"] === item))) return null'
    )
  })
})

describe('template layer emission', () => {
  it('renders keyed row subscriptions as memoized row items, plain or virtual', async () => {
    /** Generated page module. */
    const source = await emitNodes(TEMPLATE_NODES)
    expect(source).toContain('const RowItem_keyed_sub = memo(function RowItem_keyed_sub(')
    expect(source).toContain(
      'return <Fragment><Node_ks_a item={item} itemIndex={props.itemIndex} /><Node_ks_b item={item} itemIndex={props.itemIndex} /></Fragment>'
    )
    expect(nodeBlock(source, 'keyed-sub')).toContain(
      '{tplRowKeys.map((rowKey, itemIndex) => <RowItem_keyed_sub key={rowKey} rowKey={rowKey} itemIndex={itemIndex} rowStore={store_ui} />)}'
    )
    expect(nodeBlock(source, 'keyed-virtual')).toContain(
      '<VirtualList rows={tplRowKeys} itemHeight={32} overscan={4} height={300} getKey={(rowKey) => rowKey} renderRow={(rowKey, itemIndex) => <RowItem_keyed_virtual rowKey={rowKey} itemIndex={itemIndex} rowStore={store_ui} />} />'
    )
  })

  it('renders plain virtual lists with fragments, single rows and keys', async () => {
    /** Generated page module. */
    const source = await emitNodes(TEMPLATE_NODES)
    expect(nodeBlock(source, 'virtual-many')).toMatch(
      /<VirtualList rows=\{\(Array\.isArray\(\w+\) \? \w+ : \[\]\) as any\[\]\} itemHeight=\{20\} getKey=\{\(item, itemIndex\) => String\(\(item as any\)\?\.\["id"\] \?\? itemIndex\)\} renderRow=\{\(item, itemIndex\) => <Fragment><Node_vm_a item=\{item\} itemIndex=\{itemIndex\} \/><Node_vm_b item=\{item\} itemIndex=\{itemIndex\} \/><\/Fragment>\} \/>/
    )
    expect(nodeBlock(source, 'virtual-one')).toMatch(
      /itemHeight=\{20\} overscan=\{2\} height=\{100\} renderRow=\{\(item, itemIndex\) => <Node_vo_a item=\{item\} itemIndex=\{itemIndex\} \/>\} \/>/
    )
    expect(nodeBlock(source, 'virtual-empty')).not.toContain('VirtualList')
  })

  it('renders plain lists with fragments per row and nothing without children', async () => {
    /** Generated page module. */
    const source = await emitNodes(TEMPLATE_NODES)
    expect(nodeBlock(source, 'plain-many')).toContain(
      '.map((item, itemIndex) => <Fragment key={String(itemIndex)}><Node_pm_a item={item} itemIndex={itemIndex} /><Node_pm_b item={item} itemIndex={itemIndex} /></Fragment>)}'
    )
    expect(nodeBlock(source, 'plain-empty')).not.toContain('.map(')
  })
})

describe('attributes layer emission', () => {
  it('hoists static attrs, trims class names and maps style hooks to custom properties', async () => {
    /** Generated page module. */
    const source = await emitNodes(ATTR_NODES)
    expect(source).toContain(
      'const ATTRS_static_attrs = { "dir": "ltr", "tabIndex": 0, "role": "region", "aria-label": "Static", "data-kind": "static" } as const'
    )
    expect(source).toContain(
      'const STYLE_static_attrs = {"color":"red","--accent":"blue"} as const'
    )
    expect(nodeBlock(source, 'static-attrs')).toContain(
      'attrs={ATTRS_static_attrs} className={"card"} style={STYLE_static_attrs}'
    )
  })

  it('memoizes attrs that read bindings, $t values and template items', async () => {
    /** Generated page module. */
    const source = await emitNodes(ATTR_NODES)
    /** Generated `dynamic-attrs` node; a `$t` value is lifted like any other binding. */
    const dynamic = nodeBlock(source, 'dynamic-attrs')
    expect(dynamic).toContain('const attr_aria_label = t("common:hi", {"n":2})')
    expect(dynamic).toContain(
      'const attrs = useMemo(() => ({ "aria-label": attr_aria_label, "aria-busy": attr_aria_busy }), [attr_aria_label, attr_aria_busy])'
    )
    /** Generated `item-attrs` node; `$item` values are lifted like bindings too. */
    const itemAttrs = nodeBlock(source, 'item-attrs')
    expect(itemAttrs).toContain('const attr_data_id = (item as any)?.["id"]')
    expect(itemAttrs).toContain(
      'const attrs = useMemo(() => ({ "data-id": attr_data_id, "data-row": attr_data_row }), [attr_data_id, attr_data_row])'
    )
  })

  it('merges a bound or prop class with the static class', async () => {
    /** Generated page module. */
    const source = await emitNodes(ATTR_NODES)
    expect(nodeBlock(source, 'bound-class')).toMatch(
      /className=\{\[\w+, "extra"\]\.filter\(Boolean\)\.join\(' '\)\}/
    )
    expect(nodeBlock(source, 'only-bound-class')).toMatch(/className=\{\w+\}/)
    expect(nodeBlock(source, 'prop-class')).toContain('className={"from-prop extra"}')
  })

  it('wraps boundary nodes with an optional fallback text', async () => {
    /** Generated page module. */
    const source = await emitNodes(ATTR_NODES)
    expect(nodeBlock(source, 'guarded')).toContain('<NodeErrorBoundary fallbackText={"Broken"}>')
    expect(nodeBlock(source, 'guarded-plain')).toContain('<NodeErrorBoundary>')
  })

  it('bridges preview states into attrs and classes in dev output only', async () => {
    /** Dev page module. */
    const dev = await emitNodes(ATTR_NODES, true)
    /** Generated dev `stated` node. */
    const stated = nodeBlock(dev, 'stated')
    expect(stated).toContain(
      'const attrs = useMemo(() => mergePreviewStateAttrs(ATTRS_stated, previewState), [previewState])'
    )
    expect(dev).toContain('const STATE_CLASS_stated = {"hover":"hovered"} as const')
    expect(stated).toMatch(
      /className=\{mergePreviewStateClassName\("base ts-node-p-stated hover:hovered", previewState, STATE_CLASS_stated\)\}/
    )
    /** Generated dev `unstated` node. */
    const unstated = nodeBlock(dev, 'unstated')
    expect(unstated).toContain('mergePreviewStateAttrs(undefined, previewState)')
    expect(unstated).not.toContain('mergePreviewStateClassName')
    expect(nodeBlock(dev, 'dynamic-attrs')).toContain(
      'mergePreviewStateAttrs({ "aria-label": attr_aria_label, "aria-busy": attr_aria_busy }, previewState), [attr_aria_label, attr_aria_busy, previewState])'
    )
    expect(nodeBlock(await emitNodes(ATTR_NODES), 'stated')).not.toContain('previewState')
  })
})

describe('theme stylesheet', () => {
  /** Project whose units are two themes and one store. */
  const project = {
    units: new Map<string, unknown>([
      [
        'theme:brand',
        {
          id: 'brand',
          path: 'themes/brand.ts',
          config: {
            kind: 'theme',
            default: 'light',
            system: true,
            tokens: { light: { '--bg': '#fff', fg: '#000' }, dark: { bg: '#000' }, empty: {} },
            classes: { card: { padding: '4px' }, '.chip': { margin: '0' }, blank: {} }
          }
        }
      ],
      [
        'theme:bare',
        {
          id: 'bare',
          path: 'themes/bare.ts',
          config: { kind: 'theme', default: 'missing', system: true, tokens: { dark: {} } }
        }
      ],
      ['store:ui', { id: 'ui', path: 'stores/ui.ts', config: { kind: 'store' } }]
    ])
  } as unknown as IProject

  it('emits default, named, system-dark and class rules', () => {
    /** Compiled stylesheet. */
    const css = emitThemesCss(project) ?? ''
    expect(css).toContain('/* Theme "brand" (themes/brand.ts) */')
    expect(css).toContain(':root {\n  --bg: #fff;\n  --fg: #000;\n}')
    expect(css).toContain('[data-theme="dark"], .dark {\n  --bg: #000;\n}')
    expect(css).not.toContain('.empty')
    expect(css).toContain(
      '@media (prefers-color-scheme: dark) {\n  :root:not([data-theme]) {\n  --bg: #000;\n  }\n}'
    )
    expect(css).toContain('.card {\n  padding: 4px;\n}')
    expect(css).toContain('.chip {\n  margin: 0;\n}')
    expect(css).not.toContain('.blank')
    expect(css).toContain('/* Theme "bare" (themes/bare.ts) */')
    expect(hasThemeUnits(project)).toBe(true)
  })

  it('emits nothing for projects without themes', () => {
    /** Project with no units. */
    const empty = { units: new Map() } as unknown as IProject
    expect(emitThemesCss(empty)).toBeUndefined()
    expect(hasThemeUnits(empty)).toBe(false)
  })
})
