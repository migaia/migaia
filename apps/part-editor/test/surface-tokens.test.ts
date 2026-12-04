/**
 * The appearance section radius and shadow selects are composed in `pages/editor.json` from shadcn
 * stack, text and select parts. Each shows the step the selected node's class list sets; a pick
 * replaces that step in the class list (`rounded-*`, `shadow-*`) and writes it through patch-node,
 * so generated output carries no inline style.
 */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { computeSurfaceView } from '../metadata/derives/surface-view.ts'
import { surfaceStepChange } from '../metadata/effects/surface-step-change.ts'
import { surfaceStep, withSurfaceStep } from '../metadata/helpers/surface-tokens.ts'
import { studioMessages } from '../metadata/messages/studio.ts'
import type { IPage } from '../metadata/types.ts'

/** In-memory store with the `get`/`update` surface effects use. */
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

/** Loose metadata node shape read from page JSON. */
type IPageNode = {
  readonly id?: string
  readonly part?: string
  readonly className?: string
  readonly aria?: Readonly<Record<string, unknown>>
  readonly template?: Readonly<Record<string, unknown>>
  readonly on?: Readonly<Record<string, unknown>>
  readonly props?: Readonly<Record<string, unknown>>
  readonly bind?: Readonly<Record<string, unknown>>
  readonly children?: readonly IPageNode[]
}

/** Returns the node with `id` below `node`, or undefined. */
function findNode(node: unknown, id: string): IPageNode | undefined {
  if (Array.isArray(node)) {
    for (const item of node) {
      /** Match inside this array entry. */
      const hit = findNode(item, id)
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

/** Part and class of every node in the subtree, nested like the tree. */
function shapeOf(node: IPageNode | undefined): unknown {
  return [node?.part, node?.className, (node?.children ?? []).map((child) => shapeOf(child))]
}

/** The editor page node tree. */
const EDITOR_PAGE: unknown = JSON.parse(
  readFileSync(new URL('../metadata/pages/editor.json', import.meta.url), 'utf8')
)

/** Page whose `card` node has a radius and no shadow. */
const PAGE = {
  id: 'orders',
  root: {
    id: 'root',
    part: 'shadcn:stack',
    children: [{ id: 'card', part: 'shadcn:card', className: 'p-4 rounded-lg' }]
  }
} as unknown as IPage

/** Binding of surface view field `select`. */
function view(select: string) {
  return { derive: 'surface-view', select }
}

/** Read-only binding. */
const READ_ONLY = { derive: 'toolbar-view', select: 'readOnly' }

describe('surface tokens', () => {
  it('reads the step a class list sets, ignoring other utilities of the same prefix', () => {
    expect([
      surfaceStep('p-4 rounded-lg shadow-none', 'radius'),
      surfaceStep('p-4 rounded-lg shadow-none', 'shadow'),
      surfaceStep('rounded-full shadow', 'radius'),
      surfaceStep('', 'shadow')
    ]).toEqual(['lg', 'none', '', ''])
  })

  it('replaces only the scale step of the property', () => {
    expect([
      withSurfaceStep('p-4 rounded-lg rounded-t-none', 'radius', 'sm'),
      withSurfaceStep('  ', 'shadow', 'md')
    ]).toEqual(['p-4 rounded-t-none rounded-sm', 'shadow-md'])
  })

  it('shows the selected node steps and offers every step by its local name', () => {
    /** View of the selected card in Chinese. */
    const surface = computeSurfaceView({
      draft: { page: PAGE, selected: 'card' },
      ui: { locale: 'zh' }
    })
    /** Chinese studio messages. */
    const zh = studioMessages.zh
    expect(surface).toEqual({
      radiusStep: 'lg',
      shadowStep: '',
      surfaceSteps: [
        { id: 'sm', label: zh.tokenSm },
        { id: 'md', label: zh.tokenMd },
        { id: 'lg', label: zh.tokenLg },
        { id: 'xl', label: zh.tokenXl },
        { id: 'none', label: zh.tokenNone }
      ]
    })
  })

  it('writes the class list with the picked step through patch-node', async () => {
    /** Pages written to the dev server. */
    const written: unknown[] = []
    /** Draft store with the card selected. */
    const draft = new FakeStore<Record<string, unknown>>({
      page: PAGE,
      selected: 'card',
      past: [],
      future: [],
      i18nPast: [],
      i18nFuture: []
    })
    await surfaceStepChange({
      detail: { property: 'shadow', step: 'md' },
      stores: {
        draft,
        project: new FakeStore({ projectId: 'acme/shop' }),
        ui: new FakeStore({ writeStatus: { phase: 'idle' } })
      },
      resources: {
        'dev-server': {
          writePage: async (args: { readonly page: unknown }) => {
            written.push(args.page)
            return { ok: false, error: 'stop' }
          }
        }
      }
    } as never)
    /** Card node of the written page. */
    const card = (written[0] as IPage | undefined)?.root.children?.[0]
    expect(card?.className).toBe('p-4 rounded-lg shadow-md')
  })

  it('compose the selects from stack, text and select parts', () => {
    expect(shapeOf(findNode(EDITOR_PAGE, 'surface-tokens'))).toEqual([
      'shadcn:stack',
      'grid grid-cols-2',
      ['radius', 'shadow'].map(() => [
        'shadcn:stack',
        'min-w-0',
        [
          ['shadcn:text', 'text-[10px] text-muted-foreground', []],
          [
            'shadcn:select',
            undefined,
            [
              ['shadcn:select-trigger', 'h-7 text-xs', []],
              ['shadcn:select-content', undefined, [['shadcn:select-item', 'text-xs', []]]]
            ]
          ]
        ]
      ])
    ])
  })

  it('wire each select to its step and write the pick', () => {
    expect(
      [
        ['radius', 'styleRadius'],
        ['shadow', 'styleShadow']
      ].map(([property, label]) => {
        /** Select of the property. */
        const select = findNode(EDITOR_PAGE, `surface-${property}`)
        /** Its trigger and option list. */
        const [trigger, list] = [`surface-${property}-trigger`, `surface-${property}-list`].map(
          (id) => findNode(EDITOR_PAGE, id)
        )
        return [
          findNode(EDITOR_PAGE, `surface-${property}-label`)?.props,
          [select?.bind, select?.on],
          [trigger?.aria, trigger?.props],
          [list?.template, list?.children?.[0]?.bind],
          label
        ]
      })
    ).toEqual(
      [
        ['radius', 'styleRadius'],
        ['shadow', 'styleShadow']
      ].map(([property, label]) => [
        { variant: 'inherit', text: { $t: `studio:${label}` } },
        [
          { value: view(`${property}Step`), disabled: READ_ONLY },
          {
            change: {
              steps: [
                {
                  effect: 'surface-step-change',
                  args: { property, step: { $event: true } }
                }
              ]
            }
          }
        ],
        [
          { label: { $t: `studio:${label}` } },
          {
            size: 'sm',
            testId: `style-${property}`,
            placeholder: { $t: 'studio:tokenUnset' }
          }
        ],
        [
          { rows: view('surfaceSteps'), itemKey: 'id' },
          { value: { $item: 'id' }, text: { $item: 'label' } }
        ],
        label
      ])
    )
  })
})
