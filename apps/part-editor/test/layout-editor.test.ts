/**
 * The inspector layout editor is composed in `pages/editor.json`. The layout editor view gives the
 * selected node's layout at the active device width: the breakpoint badge and visibility toggle,
 * and, for a container, the direction and alignment buttons and the wrap, gap, justify and column
 * selects; for every node the padding, margin and span selects. Every control sends one `{ field,
 * value }` edit that `apply-layout` turns into a layout patch.
 */
import { describe, expect, it } from 'vitest'
import { computeLayoutEditorView } from '../metadata/derives/layout-editor-view.ts'
import { applyLayout } from '../metadata/effects/apply-layout.ts'
import { extractThemeSpacingTokens, readNodeLayoutView } from '../metadata/helpers/e4-ops.ts'
import { layoutFieldPatch } from '../metadata/helpers/layout-field-patch.ts'
import { initial as uiInitial } from '../metadata/stores/ui.ts'
import type { INode, IPage, IState } from '../metadata/types.ts'
import { readComposed } from '../../part-console/test/composed-metadata.ts'

/** Loose metadata node shape read from page JSON. */
type IPageNode = {
  readonly id?: string
  readonly part?: string
  readonly props?: Readonly<Record<string, unknown>>
  readonly template?: unknown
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

/** Project with a container stack part, a leaf button part and a theme with spacing tokens. */
const STATE = {
  units: [
    { kind: 'part', id: 'shadcn:stack', path: 'x', config: { kind: 'part', container: true } },
    { kind: 'part', id: 'shadcn:button', path: 'y', config: { kind: 'part' } },
    {
      kind: 'theme',
      id: 'default',
      path: 'themes/default.ts',
      config: { kind: 'theme', tokens: { spacing: { sm: '8px', md: '16px', lg: '24px' } } }
    }
  ]
} as unknown as IState

/** Row stack with a gap and centred items, holding one button. */
const ROW: INode = {
  id: 'row',
  part: 'shadcn:stack',
  className: 'flex flex-row gap-4 items-center',
  children: [{ id: 'go', part: 'shadcn:button' }]
} as unknown as INode

/** Page holding the row. */
const PAGE = {
  id: 'orders',
  root: { id: 'root', part: 'shadcn:stack', children: [ROW] }
} as unknown as IPage

/** Layout editor view of `selected` at `deviceWidth`. */
function layoutView(
  options: {
    readonly selected?: string | undefined
    readonly deviceWidth?: 'desktop' | 'tablet' | 'mobile'
    readonly locale?: 'en' | 'zh'
    readonly readOnly?: boolean
  } = {}
) {
  return computeLayoutEditorView({
    draft: { page: PAGE, selected: 'selected' in options ? options.selected : 'row' },
    project: {
      projectId: 'p',
      projects: options.readOnly === true ? [{ id: 'p', readOnly: true }] : [],
      state: STATE
    } as never,
    ui: { deviceWidth: options.deviceWidth ?? 'desktop', locale: options.locale ?? 'en' }
  })
}

describe('layout editor view', () => {
  it('shows nothing without a selection', () => {
    expect(layoutView({ selected: undefined }).visible).toBe(false)
  })

  it('names the device width and offers to hide the node there', () => {
    /** View at the phone width in Chinese. */
    const view = layoutView({ deviceWidth: 'mobile', locale: 'zh' })
    expect(view.breakpointLabel).toMatch(/\p{Script=Han}/u)
    expect([view.hidden, view.nextHidden, view.hiddenVariant]).toEqual([false, true, 'outline'])
  })

  it('marks the current direction and alignment of a container', () => {
    /** Desktop view of the row. */
    const view = layoutView()
    /** Layout the node holds. */
    const stored = readNodeLayoutView(ROW, 'desktop')
    expect([view.isContainer, view.showHint]).toEqual([true, false])
    expect(
      view.directions.map((button) => [button.testId, button.variant, button.field, button.value])
    ).toEqual([
      [
        'layout-direction-row',
        stored.direction === 'row' ? 'secondary' : 'outline',
        'direction',
        'row'
      ],
      [
        'layout-direction-column',
        stored.direction === 'column' ? 'secondary' : 'outline',
        'direction',
        'column'
      ]
    ])
    expect(view.aligns.map((button) => button.testId)).toEqual([
      'layout-align-start',
      'layout-align-center',
      'layout-align-end',
      'layout-align-stretch'
    ])
    expect(view.aligns.find((button) => button.value === stored.align)?.variant).toBe('secondary')
  })

  it('offers spacing tokens with an unset choice and shows the stored gap', () => {
    /** Gap select of the row. */
    const gap = layoutView().flexSelects.find((select) => select.testId === 'layout-gap')!
    /** Spacing tokens of the theme. */
    const tokens = extractThemeSpacingTokens(STATE.units)
    expect(gap.choices.map((choice) => choice.value)).toEqual([
      '__unset__',
      ...tokens.map((token) => token.px)
    ])
    expect(gap.value).toBe(readNodeLayoutView(ROW, 'desktop').gap || '__unset__')
    expect(gap.field).toBe('gap')
  })

  it('lists every select once by its test id', () => {
    /** View of the row. */
    const view = layoutView()
    expect(
      [...view.flexSelects, ...view.gridSelects, ...view.boxSelects, ...view.spanSelects].map(
        (select) => select.testId
      )
    ).toEqual([
      'layout-wrap',
      'layout-gap',
      'layout-justify',
      'layout-grid-columns',
      'layout-padding',
      'layout-margin',
      'layout-col-span',
      'layout-row-span'
    ])
    expect(view.spanSelects[0]!.choices.map((choice) => choice.value)).toEqual([
      '__unset__',
      '1',
      '2',
      '3',
      '4',
      '6',
      '12'
    ])
  })

  it('hints instead of flex controls on a node that holds no children', () => {
    /** View of the button. */
    const view = layoutView({ selected: 'go' })
    expect([view.isContainer, view.showHint]).toEqual([false, true])
  })

  it('locks the controls of a read-only project', () => {
    expect(layoutView({ readOnly: true }).readOnly).toBe(true)
  })
})

describe('layout field edits', () => {
  it('turn one field edit into a layout patch, unset clearing the field', () => {
    expect(layoutFieldPatch({ field: 'gap', value: '__unset__' })).toEqual({ gap: '' })
    expect(layoutFieldPatch({ field: 'gap', value: '24px' })).toEqual({ gap: '24px' })
    expect(layoutFieldPatch({ field: 'colSpan', value: '3' })).toEqual({ colSpan: 3 })
    expect(layoutFieldPatch({ field: 'rowSpan', value: '__unset__' })).toEqual({ rowSpan: 0 })
    expect(layoutFieldPatch({ field: 'justify', value: '__unset__' })).toEqual({ justify: 'start' })
    expect(layoutFieldPatch({ field: 'hidden', value: true })).toEqual({ hidden: true })
    expect(layoutFieldPatch({ field: 'direction', value: 'row' })).toEqual({ direction: 'row' })
  })

  it('ignore an unknown field', () => {
    expect(layoutFieldPatch({ field: 'color', value: 'red' })).toBeUndefined()
    expect(layoutFieldPatch(undefined)).toBeUndefined()
  })
})

/** In-memory store with the `get`/`update` shape effects use. */
class FakeStore<T> {
  /** Current value. */
  #value: T
  /** Creates the store with `value`. */
  constructor(value: T) {
    this.#value = value
  }
  /** Current value. */
  get(): T {
    return this.#value
  }
  /** Replaces the value with `fn(value)`. */
  update(fn: (value: T) => T): void {
    this.#value = fn(this.#value)
  }
}

describe('layout writes', () => {
  it('write a field edit on the selected node at the desktop width', async () => {
    /** Layers written. */
    const written: unknown[] = []
    /** Context editing the row's direction. */
    const ctx = {
      detail: { field: 'direction', value: 'column' },
      stores: {
        draft: new FakeStore({
          page: PAGE,
          past: [],
          future: [],
          i18nPast: [],
          i18nFuture: [],
          selected: 'row'
        }),
        project: new FakeStore({ projectId: 'p', projects: [], state: STATE }),
        ui: new FakeStore({ ...uiInitial, deviceWidth: 'desktop' })
      },
      resources: {
        'dev-server': {
          isWriting: async () => false,
          runEditCommand: async (args: { readonly payload: unknown }) => {
            written.push(args.payload)
            return { ok: true }
          },
          getState: async () => STATE,
          getNodeCode: async () => ({ code: '' })
        }
      }
    }
    await applyLayout(ctx as never)
    expect(written).toHaveLength(1)
    expect(written[0]).toMatchObject({ nodeId: 'row', layer: 'className' })
    expect(String((written[0] as { readonly value: unknown }).value)).toContain('flex-col')
  })
})

describe('layout editor page', () => {
  it('compose the layout editor from the layout editor view without the studio part', () => {
    expect(findNode(EDITOR_PAGE, 'layout-editor')?.part).not.toBe('studio:layout-editor')
    expect(findNode(EDITOR_PAGE, 'layout-directions')?.template).toEqual({
      rows: { derive: 'layout-editor-view', select: 'directions' },
      itemKey: 'key'
    })
    expect(findNode(EDITOR_PAGE, 'layout-breakpoint')?.props?.testId).toBe('responsive-breakpoint')
    expect(findNode(EDITOR_PAGE, 'layout-hidden')?.props?.testId).toBe('responsive-hidden')
  })
})
