/**
 * The appearance section radius and shadow selects are composed in `pages/editor.json` from shadcn
 * stack, text and select parts. Each option is the selected node's class list with that step
 * (`rounded-*`, `shadow-*`) in place of the current one, so a pick writes it straight through
 * patch-node and generated output carries no inline style.
 */
import { describe, expect, it } from 'vitest'
import { computeSurfaceView } from '../metadata/derives/surface-view.ts'
import { surfaceStep, withSurfaceStep } from '../metadata/helpers/surface-tokens.ts'
import { studioMessages } from '../metadata/messages/studio.ts'
import type { IPage } from '../metadata/types.ts'
import { readComposed } from '../../part-console/test/composed-metadata.ts'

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
  readComposed(new URL('../metadata/pages/editor.json', import.meta.url))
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

  it('offers each step as the class list it makes, by its local name', () => {
    /** View of the selected card in Chinese. */
    const surface = computeSurfaceView({
      draft: { page: PAGE, selected: 'card' },
      ui: { locale: 'zh' }
    })
    /** Chinese studio messages. */
    const zh = studioMessages.zh
    /** Steps with their Chinese names. */
    const steps = [
      ['sm', zh.tokenSm],
      ['md', zh.tokenMd],
      ['lg', zh.tokenLg],
      ['xl', zh.tokenXl],
      ['none', zh.tokenNone]
    ]
    expect(surface).toEqual({
      radiusValue: 'p-4 rounded-lg',
      shadowValue: '',
      radiusOptions: steps.map(([step, label]) => ({ id: `p-4 rounded-${step}`, label })),
      shadowOptions: steps.map(([step, label]) => ({
        id: `p-4 rounded-lg shadow-${step}`,
        label
      }))
    })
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
          { value: view(`${property}Value`), disabled: READ_ONLY },
          {
            change: {
              steps: [{ effect: 'patch-node', args: { op: 'className', value: { $event: true } } }]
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
          { rows: view(`${property}Options`), itemKey: 'id' },
          { value: { $item: 'id' }, text: { $item: 'label' } }
        ],
        label
      ])
    )
  })
})
