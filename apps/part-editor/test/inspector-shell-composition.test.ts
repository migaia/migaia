/**
 * The inspector sections and the theme token fields are composed in `pages/editor.json` from shadcn
 * parts:
 *
 * - Each section is a `shadcn:collapsible` that starts open, titled by its trigger, and shows its
 *   empty-state text instead of its fields while the selection has nothing to edit there;
 * - The theme token fields are one row per token from `theme-token-view`; typing runs
 *   `set-theme-token`, which keeps the value in the ui store and sets the CSS variable on the
 *   document root.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { computeThemeTokenView } from '../metadata/derives/theme-token-view.ts'
import { setThemeToken } from '../metadata/effects/set-theme-token.ts'
import { initial as uiInitial, type IUiState } from '../metadata/stores/ui.ts'
import { readComposed } from '../../part-console/test/composed-metadata.ts'

/** Loose metadata node shape read from page JSON. */
type IPageNode = {
  readonly id?: string
  readonly part?: string
  readonly className?: string
  readonly props?: Readonly<Record<string, unknown>>
  readonly bind?: Readonly<Record<string, unknown>>
  readonly aria?: Readonly<Record<string, unknown>>
  readonly when?: unknown
  readonly template?: { readonly rows?: unknown; readonly itemKey?: string }
  readonly on?: Readonly<Record<string, unknown>>
  readonly children?: readonly IPageNode[]
}

/** Returns the node with `id` below `node`, or undefined. */
function findNode(node: unknown, id: string): IPageNode | undefined {
  if (Array.isArray(node)) {
    for (const entry of node) {
      /** Match inside this array entry. */
      const hit = findNode(entry, id)
      if (hit !== undefined) return hit
    }
    return undefined
  }
  if (node === null || typeof node !== 'object') return undefined
  if ((node as IPageNode).id === id) return node as IPageNode
  for (const value of Object.values(node)) {
    /** Match inside this field. */
    const hit = findNode(value, id)
    if (hit !== undefined) return hit
  }
  return undefined
}

/** The editor page node tree. */
const EDITOR_PAGE: unknown = JSON.parse(
  readComposed(new URL('../metadata/pages/editor.json', import.meta.url))
)

/** Inspector sections in page order, with the selection flag of the ones that can be empty. */
const SECTIONS = [
  ['content', 'emptyContent'],
  ['layout', undefined],
  ['data', 'emptyData'],
  ['interactions', 'emptyInteractions'],
  ['appearance', undefined],
  ['accessibility', undefined],
  ['advanced', undefined]
] as const

describe('inspector sections composition', () => {
  it('composes every section as an open collapsible with a titled trigger', () => {
    for (const [section] of SECTIONS) {
      /** Section node. */
      const node = findNode(EDITOR_PAGE, `section-${section}`)
      expect(node?.part, section).toBe('shadcn:collapsible')
      expect(node?.props, section).toMatchObject({
        defaultOpen: true,
        testId: `inspector-section-${section}`
      })
      expect(node?.children?.[0], section).toMatchObject({
        part: 'shadcn:collapsible-trigger',
        props: { testId: 'section-title', text: { $t: expect.any(String) } }
      })
      expect(node?.children?.[1]?.part, section).toBe('shadcn:collapsible-content')
    }
  })

  it('shows the empty-state text instead of the fields while a section has nothing to edit', () => {
    for (const [section, flag] of SECTIONS) {
      if (flag === undefined) continue
      /** Empty flag binding of this section. */
      const empty = { derive: 'selection', select: flag }
      expect(findNode(EDITOR_PAGE, `section-${section}-empty`), section).toMatchObject({
        part: 'shadcn:text',
        when: empty,
        props: { text: { $t: expect.any(String) } }
      })
      expect(findNode(EDITOR_PAGE, `section-${section}-fields`)?.when, section).toEqual({
        $not: empty
      })
    }
  })
})

describe('theme token fields', () => {
  /** Removes the stand-in document after each case. */
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('lists one row per token with its localized name and stored value', () => {
    /** View in Chinese with a typed radius. */
    const view = computeThemeTokenView({
      ui: { locale: 'zh', themeTokens: { ...uiInitial.themeTokens, '--radius': '0.5rem' } }
    })
    expect(view.rows.map((row) => [row.token, row.label, row.testId, row.value])).toEqual([
      ['--primary', '主色', 'theme-token-primary', uiInitial.themeTokens['--primary']],
      ['--background', '背景色', 'theme-token-background', uiInitial.themeTokens['--background']],
      ['--radius', '圆角', 'theme-token-radius', '0.5rem']
    ])
  })

  it('stores a typed value and sets it on the document root; ignores unknown tokens', () => {
    /** CSS variables set on the stand-in document root. */
    const rootVars = new Map<string, string>()
    vi.stubGlobal('document', {
      documentElement: {
        style: { setProperty: (name: string, value: string) => rootVars.set(name, value) }
      }
    })
    /** Ui store the effect writes. */
    let ui: IUiState = uiInitial
    /** Effect context with only the ui store. */
    const ctx = {
      detail: { token: '--radius', value: '0.5rem' },
      stores: { ui: { get: () => ui, update: (fn: (s: IUiState) => IUiState) => (ui = fn(ui)) } }
    }
    setThemeToken(ctx as never)
    expect(ui.themeTokens['--radius']).toBe('0.5rem')
    expect([...rootVars]).toEqual([['--radius', '0.5rem']])
    setThemeToken({ ...ctx, detail: { token: '--evil', value: 'x' } } as never)
    expect(ui.themeTokens).not.toHaveProperty('--evil')
    expect(rootVars.has('--evil')).toBe(false)
  })

  it('composes the rows from the view with an input that runs set-theme-token', () => {
    /** Theme token editor node. */
    const editor = findNode(EDITOR_PAGE, 'theme-token-editor')
    expect(editor).toMatchObject({ part: 'shadcn:stack', props: { testId: 'theme-token-editor' } })
    expect(findNode(editor, 'theme-token-rows')?.template).toEqual({
      rows: { derive: 'theme-token-view', select: 'rows' },
      itemKey: 'token'
    })
    expect(findNode(editor, 'theme-token-name')?.props).toMatchObject({ text: { $item: 'label' } })
    expect(findNode(editor, 'theme-token-input')).toMatchObject({
      part: 'shadcn:input',
      props: { value: { $item: 'value' }, testId: { $item: 'testId' } },
      aria: { label: { $item: 'label' } },
      bind: { disabled: { derive: 'toolbar-view', select: 'readOnly' } },
      on: {
        change: {
          steps: [
            {
              effect: 'set-theme-token',
              args: { token: { $item: 'token' }, value: { $event: true } }
            }
          ]
        }
      }
    })
  })
})
