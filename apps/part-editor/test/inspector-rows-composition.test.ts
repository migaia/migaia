/**
 * Inspector rows composed in `pages/editor.json` from shadcn parts instead of studio parts:
 *
 * - A Data tab derive row shows its title (or its id when it has none), one badge per store it reads,
 *   and an open button that opens its source file;
 * - The free placement row of a node in a free container has one number field per axis (x, y, w, h)
 *   that patches the node style;
 * - The event adder is a select of the events the node can still handle, each labelled by its name,
 *   and choosing one adds its chain.
 */
import { describe, expect, it } from 'vitest'
import { eventOptions } from '../metadata/helpers/event-options.ts'
import { studioMessages } from '../metadata/messages/studio.ts'
import { readComposed } from '../../part-console/test/composed-metadata.ts'

/** Loose metadata node shape read from page JSON. */
type IPageNode = {
  readonly id?: string
  readonly part?: string
  readonly props?: Readonly<Record<string, unknown>>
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

describe('data tab rows', () => {
  it('composes a derive row from shadcn parts: title or id, read badges, open button', () => {
    /** Derive row node inside the derive list template. */
    const row = findNode(EDITOR_PAGE, 'derive-row')
    expect(row?.part).toBe('shadcn:stack')
    expect(findNode(row, 'derive-row-title')).toMatchObject({
      part: 'shadcn:text',
      when: { $item: 'title' },
      props: { text: { $item: 'title' } }
    })
    expect(findNode(row, 'derive-row-id')).toMatchObject({
      when: { $not: { $item: 'title' } },
      props: { text: { $item: 'id' } }
    })
    expect(findNode(row, 'derive-row-reads')?.template?.rows).toEqual({ $item: 'reads' })
    expect(findNode(row, 'derive-row-read')).toMatchObject({
      part: 'shadcn:badge',
      props: { text: { $item: true } }
    })
    expect(findNode(row, 'derive-row-open')?.on).toEqual({
      press: { steps: [{ effect: 'open-source', args: { $item: 'path' } }] }
    })
  })
})

describe('free placement row', () => {
  it('renders one number field per axis from the selection and patches the node style', () => {
    /** Free placement row node. */
    const row = findNode(EDITOR_PAGE, 'free-box-row')
    expect(row?.part).toBe('shadcn:stack')
    expect(row?.when).toEqual({ derive: 'selection', select: 'parentFree' })
    expect(findNode(row, 'free-box-fields')?.template?.rows).toEqual({
      derive: 'selection',
      select: 'freeBoxRows'
    })
    expect(findNode(row, 'free-box-axis')).toMatchObject({
      part: 'shadcn:text',
      props: { text: { $item: 'axis' } }
    })
    /** Number field of one axis. */
    const input = findNode(row, 'free-box-input')
    expect(input).toMatchObject({
      part: 'shadcn:input',
      props: { type: 'number', value: { $item: 'value' } }
    })
    expect(input?.on).toEqual({
      change: {
        steps: [
          {
            effect: 'patch-node',
            args: { op: 'style', name: { $item: 'axis' }, value: { $event: true } }
          }
        ]
      }
    })
  })
})

describe('event adder', () => {
  it('labels a known DOM event with its name and keeps another event as its id', () => {
    expect(eventOptions(['click', 'rowSelect'], studioMessages.en)).toEqual([
      { value: 'click', label: 'Click · click' },
      { value: 'rowSelect', label: 'rowSelect' }
    ])
  })

  it('is a select of the offered events that adds the chosen event', () => {
    /** Event adder node. */
    const adder = findNode(EDITOR_PAGE, 'event-add')
    expect(adder?.part).toBe('shadcn:select')
    expect(adder?.props).toEqual({ value: '' })
    expect(adder?.on).toEqual({
      change: { steps: [{ effect: 'add-event', args: { event: { $event: true } } }] }
    })
    expect(findNode(adder, 'event-add-trigger')?.props).toMatchObject({
      testId: 'event-add',
      placeholder: { $t: 'studio:eventAdd' }
    })
    expect(findNode(adder, 'event-add-options')?.template?.rows).toEqual({
      derive: 'selection',
      select: 'addEventOptions'
    })
  })
})
