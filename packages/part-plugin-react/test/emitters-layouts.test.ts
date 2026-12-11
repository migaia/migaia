/**
 * Page layout emission (`src/emitters/layouts.ts`): component layouts get a memoized wrapper that
 * passes literal, `$t` and bound props, merged attrs (static or memoized), class, style and named
 * slots; metadata-tree layouts merge the page's layout fields into the expanded root; unknown and
 * empty layouts fall back to the bare page root.
 */
import { afterEach, describe, expect, it } from 'vitest'
import {
  createFixtureRoot,
  emitFixture,
  put,
  putPage,
  putPart,
  putUnit,
  removeFixtureRoots,
  type IEmittedFiles
} from './helpers/emitters-fixture.ts'

afterEach(() => {
  removeFixtureRoots()
})

/** Writes a component layout `layouts/<id>.ts` with extra `defineLayout` fields. */
function putComponentLayout(root: string, id: string, fields: string): void {
  put(
    root,
    `layouts/${id}.ts`,
    `import { defineLayout } from '@migaia/part-host'
export default defineLayout({ component: 'Shell', ${fields} })
export function Shell(props: any) { return props.children ?? null }
`
  )
}

/** Builds the layout fixture project and returns its generated files. */
async function emitLayouts(): Promise<IEmittedFiles> {
  /** Fixture project root. */
  const root = createFixtureRoot()
  putPart(root, 'box', 'Box')
  putUnit(
    root,
    'stores',
    'ui',
    'defineStore',
    `{ initial: 'initial' }`,
    `export const initial = { name: 'Ada', mode: 'dark' }`
  )
  putUnit(
    root,
    'messages',
    'common',
    'defineMessages',
    `{ defaultLocale: 'en', catalogs: 'catalogs' }`,
    `export const catalogs = { en: { hi: 'Hi', nav: 'Navigation' } }`
  )
  putComponentLayout(
    root,
    'shell',
    `slots: ['side'], aria: { role: 'main', label: 'Shell' }, data: { kind: 'shell' }, tabIndex: -1, style: { padding: 4 }, className: 'shell', attrs: { dir: 'ltr' }`
  )
  putComponentLayout(root, 'static-shell', `attrs: { dir: 'rtl' }, data: { kind: 'static' }`)
  putComponentLayout(root, 'bare-shell', `style: {}`)
  put(
    root,
    'layouts/frame.ts',
    `import { defineLayout } from '@migaia/part-host'
export default defineLayout({
  slots: { content: { required: true } },
  className: 'frame',
  style: { margin: 0 },
  aria: { label: 'Frame' },
  data: { area: 'frame' },
  attrs: { dir: 'ltr' },
  tabIndex: 0,
  root: { id: 'frame-root', part: 'box', className: 'frame-root', props: { size: 'lg' }, children: [{ slot: 'content' }] }
})
`
  )
  put(
    root,
    'layouts/plain-frame.ts',
    `import { defineLayout } from '@migaia/part-host'
export default defineLayout({ root: { id: 'pf-root', part: 'box', children: [{ slot: 'content' }] } })
`
  )
  put(
    root,
    'layouts/empty.ts',
    `import { defineLayout } from '@migaia/part-host'\nexport default defineLayout({ slots: [] })\n`
  )
  putPage(root, {
    id: 'dynamic',
    route: '/dynamic',
    layout: 'shell',
    layoutProps: {
      title: 'Orders',
      subtitle: { $t: 'common:hi', args: { n: 1 } },
      user: { store: 'ui', select: 'name' }
    },
    layoutAria: { label: { $t: 'common:nav' } },
    layoutData: { mode: { store: 'ui', select: 'mode' } },
    layoutAttrs: { lang: 'en' },
    layoutTabIndex: 2,
    layoutStyle: { gap: 2 },
    layoutClassName: 'page',
    layoutSlots: { side: { id: 'side-node', part: 'box' } },
    root: { id: 'dyn-body', part: 'box' }
  })
  putPage(root, {
    id: 'static',
    route: '/static',
    layout: 'static-shell',
    layoutSlots: { side: { part: 'box' } },
    root: { id: 'static-body', part: 'box' }
  })
  putPage(root, {
    id: 'bare',
    route: '/bare',
    layout: 'bare-shell',
    root: { id: 'bare-body', part: 'box' }
  })
  putPage(root, {
    id: 'framed',
    route: '/framed',
    layout: 'frame',
    layoutProps: {
      title: 'Framed',
      user: { store: 'ui', select: 'name' },
      hint: { $t: 'common:hi' }
    },
    layoutClassName: 'framed',
    layoutStyle: { padding: 1 },
    layoutAria: { live: 'polite' },
    layoutData: { page: 'framed' },
    layoutAttrs: { lang: 'en' },
    layoutTabIndex: 3,
    root: { id: 'framed-body', part: 'box' }
  })
  putPage(root, {
    id: 'plain-framed',
    route: '/plain-framed',
    layout: 'plain-frame',
    root: { id: 'pf-body', part: 'box' }
  })
  putPage(root, {
    id: 'lost',
    route: '/lost',
    layout: 'nowhere',
    root: { id: 'lost-body', part: 'box' }
  })
  putPage(root, {
    id: 'hollow',
    route: '/hollow',
    layout: 'empty',
    root: { id: 'hollow-body', part: 'box' }
  })
  return emitFixture(root)
}

/** Returns the generated `LayoutWrapper_<page>` block of a page module. */
function wrapperBlock(source: string, pageId: string): string {
  /** Offset of the wrapper's doc comment. */
  const start = source.indexOf(`/** Layout wrapper `)
  expect(start, pageId).toBeGreaterThanOrEqual(0)
  return source.slice(start, source.indexOf('\n})', start))
}

describe('component layout wrapper', () => {
  it('passes literal, $t and bound props with memoized dynamic attrs, class, style and slots', async () => {
    /** Generated `dynamic` page module. */
    const source = (await emitLayouts()).file('pages/dynamic.tsx')
    expect(source).toContain('const STYLE_LayoutWrapper_dynamic = {"padding":4,"gap":2} as const')
    /** Generated wrapper component. */
    const code = wrapperBlock(source, 'dynamic')
    expect(code).toContain('/** Layout wrapper "shell" for page "dynamic". */')
    expect(code).toContain('  const t = useT(i18n)')
    expect(code).toMatch(/const lp_user = .+/)
    expect(code).toMatch(/const attr_data_mode = .+/)
    expect(code).toContain(
      'const attrs = useMemo(() => ({ "dir": "ltr", "lang": "en", "tabIndex": 2, "role": "main", "aria-label": t("common:nav"), "data-kind": "shell", "data-mode": attr_data_mode }), [attr_data_mode, t])'
    )
    expect(code).toContain(
      'return <Layout_shell title={"Orders"} subtitle={t("common:hi", {"n":1})} user={lp_user} attrs={attrs} className={"shell page"} style={STYLE_LayoutWrapper_dynamic} side={<Node_side_node />}><Node_dyn_body /></Layout_shell>'
    )
  })

  it('hoists static attrs and names slot overrides without ids after the host', async () => {
    /** Generated `static` page module. */
    const source = (await emitLayouts()).file('pages/static.tsx')
    expect(source).toContain(
      'const ATTRS_LayoutWrapper_static = { "dir": "rtl", "data-kind": "static" } as const'
    )
    expect(source).toContain(
      'return <Layout_static_shell attrs={ATTRS_LayoutWrapper_static} side={<Node_static__layout_static_shell__slot_side />}><Node_static_body /></Layout_static_shell>'
    )
    expect(source).not.toContain('useT(i18n)')
  })

  it('emits a bare wrapper when the layout declares nothing to pass', async () => {
    /** Generated `bare` page module. */
    const source = (await emitLayouts()).file('pages/bare.tsx')
    expect(source).toContain('return <Layout_bare_shell><Node_bare_body /></Layout_bare_shell>')
    expect(source).not.toContain('STYLE_LayoutWrapper_bare')
  })
})

describe('metadata layout expansion', () => {
  it('merges layout and page fields into the expanded layout root', async () => {
    /** Generated `framed` page module. */
    const source = (await emitLayouts()).file('pages/framed.tsx')
    /** Expanded layout root node. */
    const rootId = 'Node_framed__layout_frame__frame_root'
    expect(source).toContain(`const ${rootId} = memo(`)
    expect(source).toContain('"frame frame-root framed"')
    expect(source).toMatch(/"margin":0[^\n]*"padding":1|margin: 0[^\n]*padding: 1/)
    expect(source).toContain('size={"lg"}')
    expect(source).toContain('title={"Framed"}')
    expect(source).toContain('hint={t("common:hi")}')
    expect(source).toMatch(/user=\{\w+\}/)
    for (const attr of [
      '"aria-label": "Frame"',
      '"aria-live": "polite"',
      '"data-area": "frame"',
      '"data-page": "framed"',
      '"lang": "en"'
    ])
      expect(source, attr).toContain(attr)
    expect(source).toContain('<Node_framed_body />')
  })

  it('expands a layout tree that adds no fields of its own', async () => {
    /** Generated `plain-framed` page module. */
    const source = (await emitLayouts()).file('pages/plain-framed.tsx')
    expect(source).toContain('const Node_plain_framed__layout_plain_frame__pf_root = memo(')
    expect(source).toContain('<Node_pf_body />')
  })

  it('renders the bare page root for unknown layouts and layouts without root or component', async () => {
    /** Generated files of the fixture. */
    const out = await emitLayouts()
    for (const [page, body] of [
      ['lost', 'lost_body'],
      ['hollow', 'hollow_body']
    ] as const) {
      /** Generated page module. */
      const source = out.file(`pages/${page}.tsx`)
      expect(source).toContain(`return <Node_${body} />`)
      expect(source).not.toContain('Layout')
    }
  })
})
