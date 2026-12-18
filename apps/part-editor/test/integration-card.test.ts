/**
 * Data panel integration cards are composed in `pages/editor.json` from shadcn stack, heading, text
 * and button parts. The integrations view gives each card its meta line, its package tags and the
 * flags that hide the empty package row and the empty "used by" note. The catalog sends each
 * integration's packages as a name-to-version record.
 */
import { describe, expect, it } from 'vitest'
import { computeIntegrationsView } from '../metadata/derives/integrations-view.ts'
import { readComposed } from '../../part-console/test/composed-metadata.ts'

/** Loose metadata node shape read from page JSON. */
type IPageNode = {
  readonly id?: string
  readonly part?: string
  readonly className?: string
  readonly aria?: Readonly<Record<string, unknown>>
  readonly data?: Readonly<Record<string, unknown>>
  readonly template?: Readonly<Record<string, unknown>>
  readonly when?: unknown
  readonly on?: Readonly<Record<string, unknown>>
  readonly props?: Readonly<Record<string, unknown>>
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

/** The editor page node tree. */
const EDITOR_PAGE: unknown = JSON.parse(
  readComposed(new URL('../metadata/pages/editor.json', import.meta.url))
)

describe('integration cards', () => {
  it('give each card a meta line, package tags and flags for its optional rows', () => {
    /** Two integrations: one with packages and referrers, one bare. */
    const view = computeIntegrationsView({
      project: {
        state: undefined,
        integrations: [
          {
            id: 'charts',
            name: 'Charts',
            category: 'library',
            version: '2.0.0',
            status: 'approved',
            packages: { echarts: '5.0.0', zrender: '5.0.0' },
            enabled: true,
            referrers: ['orders']
          },
          {
            id: 'bare',
            name: 'Bare',
            category: 'platform',
            version: '1.0.0',
            status: 'blocked',
            packages: {},
            enabled: false,
            referrers: []
          }
        ]
      },
      ui: { locale: 'en' }
    })
    expect(
      view.integrations.map((card) => [
        card.meta,
        card.packageTags,
        card.hasPackages,
        card.hasUsedBy
      ])
    ).toEqual([
      [
        'library · 2.0.0',
        [
          { id: 'echarts', name: 'echarts' },
          { id: 'zrender', name: 'zrender' }
        ],
        true,
        true
      ],
      ['platform · 1.0.0', [], false, false]
    ])
  })

  it('compose the card from stack, heading, text and button parts', () => {
    /** The templated integration card. */
    const card = findNode(EDITOR_PAGE, 'integration-card')
    /** Card head row. */
    const head = card?.children?.[0]
    /** Package tag row. */
    const tags = card?.children?.[1]
    /** Card foot row. */
    const foot = card?.children?.[2]
    expect([
      [card?.part, card?.className, card?.aria],
      [
        head?.className,
        head?.children?.[0]?.children?.map((child) => [child.part, child.className])
      ],
      [
        head?.children?.[1]?.className,
        head?.children?.[1]?.children?.map((child) => [child.part, child.data])
      ],
      [tags?.when, tags?.template, tags?.children?.map((child) => [child.part, child.className])],
      [foot?.className, foot?.children?.map((child) => [child.part, child.when])]
    ]).toEqual([
      ['shadcn:stack', 'ts-card', { role: 'article' }],
      [
        'ts-card-head',
        [
          ['shadcn:heading', 'truncate'],
          ['shadcn:text', 'ts-mono']
        ]
      ],
      [
        'ts-tag',
        [
          ['shadcn:stack', { tone: { $item: 'statusTone' } }],
          ['shadcn:text', undefined]
        ]
      ],
      [
        { $item: 'hasPackages' },
        { rows: { $item: 'packageTags' }, itemKey: 'id' },
        [['shadcn:text', 'ts-tag ts-mono']]
      ],
      [
        'ts-card-foot',
        [
          ['shadcn:text', { $item: 'hasUsedBy' }],
          ['shadcn:button', undefined]
        ]
      ]
    ])
  })

  it('toggle the integration from a pressed-state button that keeps the old action', () => {
    /** The toggle button in the card foot. */
    const toggle = findNode(EDITOR_PAGE, 'integration-card')?.children?.[2]?.children?.[1]
    expect([toggle?.className, toggle?.aria, toggle?.props, toggle?.on]).toEqual([
      'ts-btn ts-btn-sm ml-auto',
      { pressed: { $item: 'enabled' } },
      {
        variant: 'ghost',
        label: { $item: 'toggleLabel' },
        disabled: { $item: 'disabled' },
        title: { $item: 'disabledReason' }
      },
      {
        press: {
          steps: [
            {
              effect: 'integrations-action',
              args: { id: { $item: 'id' }, enabled: { $item: 'enabled' } }
            }
          ]
        }
      }
    ])
  })
})
