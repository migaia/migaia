/**
 * Palette sub-parts: a part that declares preview parents (`editor.preview.parents`) lives inside
 * its outermost parent, so the palette lists it under that parent's row instead of beside it. The
 * parent row says how many parts it holds and opens or closes them. They start closed, except for
 * the parts used by the selected node and the nodes above it, which start open so the parts that
 * fit where the user is editing are at hand. Once the user opens or closes a parent, that choice
 * holds wherever the selection moves. While the user searches or filters, every matching part is
 * listed flat, so a search still finds a sub-part. A sub-part whose parent is not in the palette
 * stays a plain row. A sub-part whose parent is itself a sub-part goes under the outermost listed
 * part, so it is never hidden. Parts nest only inside their own scope: a project part that declares
 * a platform parent stays in the project scope.
 */
import { describe, expect, it } from 'vitest'
import { computePaletteView } from '../metadata/derives/palette-view.ts'
import { togglePaletteParent } from '../metadata/effects/toggle-palette-parent.ts'
import { initial as paletteInitial } from '../metadata/stores/palette.ts'
import { initial as uiInitial, type IUiState } from '../metadata/stores/ui.ts'
import type { IState } from '../metadata/types.ts'
import { readComposed } from '../../part-console/test/composed-metadata.ts'

/** Loose metadata node shape read from page JSON. */
type IPageNode = {
  readonly id?: string
  readonly part?: string
  readonly className?: string
  readonly aria?: Readonly<Record<string, unknown>>
  readonly data?: Readonly<Record<string, unknown>>
  readonly when?: unknown
  readonly on?: Readonly<Record<string, unknown>>
  readonly props?: Readonly<Record<string, unknown>>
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

/** Platform part `id` in category `category`, inside `parents` when given. */
function platformPart(id: string, title: string, parents?: readonly string[]) {
  return {
    kind: 'part',
    id,
    origin: 'plugin',
    path: `plugins/shadcn/${id}`,
    config: {
      kind: 'part',
      props: {},
      editor: {
        category: 'disclosure',
        title: { zh: title, en: title },
        ...(parents === undefined
          ? {}
          : { preview: { parents: parents.map((part) => ({ part })) } })
      }
    }
  }
}

/**
 * Tabs with three parts inside it (one of them declared inside another sub-part), and a sub-part
 * whose parent is not in the palette.
 */
const STATE = {
  tenant: 'demo',
  workspace: 'acme',
  project: 'acme/shop',
  units: [
    platformPart('shadcn:tabs', 'Tabs'),
    platformPart('shadcn:tabs-list', 'Tab list', ['shadcn:tabs']),
    platformPart('shadcn:tabs-trigger', 'Tab', ['shadcn:tabs', 'shadcn:tabs-list']),
    platformPart('shadcn:tab-badge', 'Tab badge', ['shadcn:tabs-trigger']),
    platformPart('shadcn:orphan-item', 'Orphan', ['shadcn:missing']),
    {
      kind: 'part',
      id: 'shop-tab',
      path: 'parts/shop-tab/index.tsx',
      config: {
        kind: 'part',
        props: {},
        editor: {
          category: 'disclosure',
          title: { zh: 'Shop tab', en: 'Shop tab' },
          preview: { parents: [{ part: 'shadcn:tabs' }] }
        }
      }
    }
  ]
} as unknown as IState

/** Page with tabs holding a button, the button inside a stack root. */
const PAGE = {
  id: 'home',
  root: {
    id: 'root',
    part: 'shadcn:stack',
    children: [
      { id: 'tabs-1', part: 'shadcn:tabs', children: [{ id: 'btn', part: 'shadcn:button' }] }
    ]
  }
}

/**
 * Item rows of the view with `query`, `filter`, the user's open or closed `choices` and node
 * `selected` of `PAGE` selected.
 */
function itemRows(
  query: string,
  choices: Readonly<Record<string, boolean>>,
  filter: 'all' | 'favs' = 'all',
  selected?: string
) {
  return computePaletteView({
    project: { state: STATE },
    draft: { page: PAGE as never, selected },
    ui: {
      locale: 'en',
      paletteQuery: query,
      paletteFilter: filter,
      paletteClosed: [],
      paletteParentChoices: choices
    },
    palette: { ...paletteInitial, favourites: ['shadcn:tabs-trigger'] }
  }).rows.filter((row) => row.kind === 'item')
}

describe('palette sub-parts', () => {
  it('lists a parent with its part count and keeps its parts closed at first', () => {
    expect(uiInitial.paletteParentChoices).toEqual({})
    expect(
      itemRows('', {}).map((row) => [row.id, row.nested, row.hasSubParts, row.subLabel])
    ).toEqual([
      ['shop-tab', false, false, ''],
      ['shadcn:tabs', false, true, '▸ 3'],
      ['shadcn:orphan-item', false, false, '']
    ])
  })

  it('lists the parts of an open parent right after it, marked as nested', () => {
    /** Rows with the tabs open. */
    const rows = itemRows('', { 'shadcn:tabs': true })
    expect(rows.map((row) => [row.id, row.nested, row.subLabel])).toEqual([
      ['shop-tab', false, ''],
      ['shadcn:tabs', false, '▾ 3'],
      ['shadcn:tabs-list', true, ''],
      ['shadcn:tabs-trigger', true, ''],
      ['shadcn:tab-badge', true, ''],
      ['shadcn:orphan-item', false, '']
    ])
    expect(rows[1]?.subAria).toBe('Hide parts inside Tabs')
  })

  it('keeps a project part declaring a platform parent in the project scope', () => {
    expect(
      computePaletteView({
        project: { state: STATE },
        ui: {
          locale: 'en',
          paletteQuery: '',
          paletteFilter: 'all',
          paletteClosed: [],
          paletteParentChoices: { 'shadcn:tabs': true }
        },
        palette: paletteInitial,
        draft: { page: undefined, selected: undefined }
      })
        .rows.filter((row) => row.kind === 'scope' || row.id === 'shop-tab')
        .map((row) => row.key)
    ).toEqual([
      'scope:project',
      'item:shop-tab',
      'scope:workspace-library',
      'scope:tenant-library',
      'scope:platform'
    ])
  })

  it('opens the parts of every part on the path to the selected node, unless the user chose', () => {
    expect(itemRows('', {}, 'all', 'btn').map((row) => [row.id, row.subLabel])).toEqual([
      ['shop-tab', ''],
      ['shadcn:tabs', '▾ 3'],
      ['shadcn:tabs-list', ''],
      ['shadcn:tabs-trigger', ''],
      ['shadcn:tab-badge', ''],
      ['shadcn:orphan-item', '']
    ])
    /** Rows with the user's choice closing the tabs. */
    const closed = { 'shadcn:tabs': false }
    expect(itemRows('', closed, 'all', 'btn').map((row) => row.id)).toEqual([
      'shop-tab',
      'shadcn:tabs',
      'shadcn:orphan-item'
    ])
    expect(itemRows('', closed, 'all', 'root').map((row) => row.id)).toEqual([
      'shop-tab',
      'shadcn:tabs',
      'shadcn:orphan-item'
    ])
    expect(itemRows('', { 'shadcn:tabs': true }, 'all', 'root').map((row) => row.subLabel)).toEqual(
      ['', '▾ 3', '', '', '', '']
    )
    expect(itemRows('', {}, 'all', 'root').map((row) => row.id)).toEqual([
      'shop-tab',
      'shadcn:tabs',
      'shadcn:orphan-item'
    ])
  })

  it('lists every match flat while searching or filtering', () => {
    expect(itemRows('tab', {}).map((row) => [row.id, row.nested, row.hasSubParts])).toEqual([
      ['shop-tab', false, false],
      ['shadcn:tabs', false, false],
      ['shadcn:tabs-list', false, false],
      ['shadcn:tabs-trigger', false, false],
      ['shadcn:tab-badge', false, false]
    ])
    expect(itemRows('', {}, 'favs').map((row) => row.id)).toEqual(['shadcn:tabs-trigger'])
  })

  it('records closing a shown parent and opening a hidden one', async () => {
    /** Ui store the effect writes. */
    let ui: IUiState = uiInitial
    /** Effect context with only the ui store. */
    const ctx = (id: unknown, open: unknown) => ({
      detail: { id, open },
      stores: { ui: { get: () => ui, update: (fn: (s: IUiState) => IUiState) => (ui = fn(ui)) } }
    })
    await togglePaletteParent(ctx('shadcn:tabs', false) as never)
    expect(ui.paletteParentChoices).toEqual({ 'shadcn:tabs': true })
    await togglePaletteParent(ctx('shadcn:tabs', true) as never)
    expect(ui.paletteParentChoices).toEqual({ 'shadcn:tabs': false })
    await togglePaletteParent(ctx(undefined, true) as never)
    expect(ui.paletteParentChoices).toEqual({ 'shadcn:tabs': false })
  })

  it('composes the open button on a parent chip and indents nested chips', () => {
    /** Button opening the parts of a parent. */
    const button = findNode(EDITOR_PAGE, 'palette-item-subparts')
    expect([button?.part, button?.when, button?.aria, button?.props, button?.on]).toEqual([
      'shadcn:button',
      { $item: 'hasSubParts' },
      { label: { $item: 'subAria' } },
      { variant: 'ghost', size: 'xs', label: { $item: 'subLabel' } },
      {
        press: {
          steps: [
            {
              effect: 'toggle-palette-parent',
              args: { id: { $item: 'id' }, open: { $item: 'subOpen' } }
            }
          ]
        }
      }
    ])
    /** Chip holding the drag source and the actions. */
    const chip = findNode(EDITOR_PAGE, 'palette-item-chip')
    expect([chip?.data, chip?.className?.includes('data-[nested=true]:ml-4')]).toEqual([
      { nested: { $item: 'nested' } },
      true
    ])
  })
})
