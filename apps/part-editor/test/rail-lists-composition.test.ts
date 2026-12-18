/**
 * The left rail's layouts and fragments lists and the fragment editor are composed in
 * `pages/editor.json` from shadcn parts:
 *
 * - Each list marks the open entry as current and opens an entry on press; the layouts list also has
 *   the add button that opens a new layout;
 * - The fragment editor lists the parameters with a remove button each and offers the root props that
 *   are not parameters yet; adding or removing names the parameter, and `set-fragment-params`
 *   computes the next `props` map.
 */
import { describe, expect, it } from 'vitest'
import { computeFragmentsView } from '../metadata/derives/fragments-view.ts'
import { nextFragmentParams } from '../metadata/helpers/fragment-params.ts'
import { layoutList } from '../metadata/helpers/designer-sources.ts'
import type { IState } from '../metadata/types.ts'
import { readComposed } from '../../part-console/test/composed-metadata.ts'

/** Loose metadata node shape read from page JSON. */
type IPageNode = {
  readonly id?: string
  readonly part?: string
  readonly props?: Readonly<Record<string, unknown>>
  readonly bind?: Readonly<Record<string, unknown>>
  readonly data?: Readonly<Record<string, unknown>>
  readonly aria?: Readonly<Record<string, unknown>>
  readonly when?: unknown
  readonly template?: { readonly rows?: unknown }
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

/** Project state with a fragment whose root button has a label and a variant prop. */
const STATE = {
  units: [
    {
      kind: 'part',
      id: 'shadcn:button',
      config: { kind: 'part', props: { label: 'string', variant: 'string' } }
    },
    { kind: 'layout', id: 'board', config: { title: { en: 'Board' }, root: {} } }
  ],
  fragments: [
    {
      id: 'currency-switch',
      origin: 'project',
      definition: {
        title: { en: 'Currency switch' },
        props: { label: 'text' },
        root: { id: 'b', part: 'shadcn:button' }
      }
    },
    { id: 'confirm', origin: 'plugin', definition: {} }
  ],
  projects: []
} as unknown as IState

/** Fragments view with `open` open. */
function fragmentsView(open: string | undefined) {
  return computeFragmentsView({
    project: { state: STATE, projectId: 'p', projects: [] },
    ui: { locale: 'en' },
    fragment: { id: open }
  })
}

describe('fragments view', () => {
  it('lists project fragments with the open one current', () => {
    expect(fragmentsView('currency-switch').fragments).toEqual([
      { id: 'currency-switch', label: 'Currency switch', current: 'true' }
    ])
    expect(fragmentsView(undefined).fragments[0]?.current).toBe('false')
    expect(fragmentsView(undefined).hasFragments).toBe(true)
  })

  it('gives the open fragment parameter rows and the props it can still promote', () => {
    /** View with the fragment open. */
    const view = fragmentsView('currency-switch')
    expect(view.paramRows).toEqual([
      { name: 'label', type: 'text', removeLabel: 'Remove parameter label' }
    ])
    expect(view.hasParams).toBe(true)
    expect(view.candidateOptions).toEqual([{ value: 'variant', label: 'variant' }])
    expect(view.addParamDisabled).toBe(false)
  })

  it('computes the next props map from an added or removed parameter', () => {
    expect(nextFragmentParams(STATE, 'currency-switch', { add: 'variant' })).toEqual({
      label: 'text',
      variant: 'string'
    })
    expect(nextFragmentParams(STATE, 'currency-switch', { remove: 'label' })).toBeNull()
    expect(nextFragmentParams(STATE, 'missing', { remove: 'label' })).toBeUndefined()
  })
})

describe('layouts list', () => {
  it('marks the open layout current', () => {
    expect(layoutList(STATE, 'en', 'board')).toEqual([
      { id: 'board', label: 'Board', current: 'true' }
    ])
  })
})

describe('rail lists composition', () => {
  it('composes the layouts list with its add button and one button per layout', () => {
    /** Layouts list node. */
    const list = findNode(EDITOR_PAGE, 'layouts-list')
    expect(list?.part).toBe('shadcn:stack')
    expect(findNode(list, 'layouts-add')).toMatchObject({
      part: 'shadcn:button',
      props: { testId: 'editor-add-layout-btn' },
      on: { press: { steps: [{ effect: 'open-layout-designer', args: {} }] } }
    })
    expect(findNode(list, 'layouts-items')?.props).toMatchObject({
      testId: 'editor-layouts-list'
    })
    expect(findNode(list, 'layouts-rows')?.template?.rows).toEqual({
      derive: 'designer-view',
      select: 'layouts'
    })
    expect(findNode(list, 'layouts-entry')).toMatchObject({
      aria: { current: { $item: 'current' } },
      on: {
        press: { steps: [{ effect: 'open-layout-designer', args: { layoutId: { $item: 'id' } } }] }
      }
    })
  })

  it('composes the fragments list with one button per fragment', () => {
    /** Fragments list node. */
    const list = findNode(EDITOR_PAGE, 'fragments-list')
    expect(list?.part).toBe('shadcn:stack')
    expect(findNode(list, 'fragments-items')?.props).toMatchObject({
      testId: 'editor-fragments-list'
    })
    expect(findNode(list, 'fragments-entry')).toMatchObject({
      aria: { current: { $item: 'current' } },
      on: {
        press: {
          steps: [{ effect: 'open-fragment-editor', args: { fragmentId: { $item: 'id' } } }]
        }
      }
    })
  })

  it('composes the fragment editor: parameter rows with remove buttons and the add select', () => {
    /** Fragment editor node. */
    const editor = findNode(EDITOR_PAGE, 'fragment-editor-panel')
    expect(editor?.props).toMatchObject({ testId: 'fragment-editor' })
    expect(findNode(editor, 'fragment-param-rows')?.template?.rows).toEqual({
      derive: 'fragments-view',
      select: 'paramRows'
    })
    expect(findNode(editor, 'fragment-param-row')?.data).toEqual({ param: { $item: 'name' } })
    expect(findNode(editor, 'fragment-param-remove')).toMatchObject({
      props: { testId: 'fragment-param-remove' },
      on: {
        press: { steps: [{ effect: 'set-fragment-params', args: { remove: { $item: 'name' } } }] }
      }
    })
    expect(findNode(editor, 'fragment-param-add')?.on).toEqual({
      change: { steps: [{ effect: 'set-fragment-params', args: { add: { $event: true } } }] }
    })
  })
})
