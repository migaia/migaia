/**
 * The inspector error boundary section is composed in `pages/editor.json` from shadcn stack,
 * switch, text and input parts. The switch adds or removes the selected node's boundary. The
 * fallback text, fallback part and reset list fields keep the text being typed in the UI store and
 * write the boundary when the field is left, so a reset list keeps its trailing comma while it is
 * typed and is parsed into store bindings only on write.
 */
import { describe, expect, it } from 'vitest'
import { computeBoundaryView } from '../metadata/derives/boundary-view.ts'
import { studioMessages } from '../metadata/messages/studio.ts'
import { initial as uiInitial } from '../metadata/stores/ui.ts'
import type { IPage, IState } from '../metadata/types.ts'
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

/** Binding of boundary view field `select`. */
function view(select: string) {
  return { derive: 'boundary-view', select }
}

/** Read-only binding. */
const READ_ONLY = { derive: 'toolbar-view', select: 'readOnly' }

/** Project with one store, `cart`. */
const STATE = { units: [{ kind: 'store', id: 'cart' }], storeShapes: {} } as unknown as IState

/** Page with a bare card and a card wrapped in a boundary. */
const PAGE = {
  id: 'orders',
  root: {
    id: 'root',
    part: 'shadcn:stack',
    children: [
      { id: 'plain', part: 'shadcn:card' },
      {
        id: 'guarded',
        part: 'shadcn:card',
        boundary: { fallbackText: 'Oops', resetOn: [{ store: 'cart', select: 'open' }, 'retry'] }
      }
    ]
  }
} as unknown as IPage

/** Typed text of no field. */
const NO_DRAFT = { nodeId: '', field: '', text: '' }

/** Boundary view of node `selected` with the typed text `boundaryDraft`. */
function boundaryView(
  selected: string | undefined,
  boundaryDraft: { nodeId: string; field: string; text: string } = NO_DRAFT
) {
  return computeBoundaryView({
    draft: { page: PAGE, selected },
    project: { state: STATE },
    ui: { boundaryDraft }
  })
}

describe('boundary section view', () => {
  it('starts with no typed text', () => {
    expect(uiInitial.boundaryDraft).toEqual(NO_DRAFT)
  })

  it('shows nothing without a selected node', () => {
    expect(boundaryView(undefined).hasNode).toBe(false)
  })

  it('offers to add a boundary to a bare node and to remove an existing one', () => {
    /** Views of both cards. */
    const [plain, guarded] = [boundaryView('plain'), boundaryView('guarded')]
    expect([
      [plain.hasNode, plain.enabled, plain.toggledBoundary],
      [guarded.enabled, guarded.toggledBoundary],
      [guarded.fallbackTextValue, guarded.fallbackValue, guarded.resetOnValue, guarded.draftChanged]
    ]).toEqual([
      [true, false, {}],
      [true, undefined],
      ['Oops', '', 'cart.open, retry', false]
    ])
  })

  it('shows the typed text of the node and writes it into the boundary', () => {
    /** Reset list being typed, ending in a comma. */
    const typing = boundaryView('guarded', {
      nodeId: 'guarded',
      field: 'resetOn',
      text: 'cart.items, other.x,'
    })
    /** Fallback part being typed. */
    const fallback = boundaryView('guarded', { nodeId: 'guarded', field: 'fallback', text: 'card' })
    expect([
      [typing.resetOnValue, typing.draftChanged, typing.draftBoundary],
      [fallback.fallbackValue, fallback.draftBoundary]
    ]).toEqual([
      [
        'cart.items, other.x,',
        true,
        { fallbackText: 'Oops', resetOn: [{ store: 'cart', select: 'items' }, 'other.x'] }
      ],
      [
        'card',
        {
          fallback: 'card',
          fallbackText: 'Oops',
          resetOn: [{ store: 'cart', select: 'open' }, 'retry']
        }
      ]
    ])
  })

  it('writes nothing for text that matches the saved field or belongs to another node', () => {
    expect([
      boundaryView('guarded', { nodeId: 'guarded', field: 'resetOn', text: 'cart.open,retry ' })
        .draftChanged,
      boundaryView('guarded', { nodeId: 'guarded', field: 'fallbackText', text: 'Oops' })
        .draftChanged,
      boundaryView('plain', { nodeId: 'guarded', field: 'fallbackText', text: 'Other' })
    ]).toEqual([
      false,
      false,
      expect.objectContaining({ fallbackTextValue: '', draftChanged: false })
    ])
  })
})

/** Fields in page order: id fragment, view field, label, hint and font. */
const FIELDS = [
  [
    'fallback-text',
    'fallbackText',
    'boundaryFallbackText',
    'boundaryFallbackTextHint',
    'h-7 text-[11px]'
  ],
  ['fallback', 'fallback', 'boundaryFallback', 'boundaryFallbackHint', 'h-7 font-mono text-[11px]'],
  ['reset-on', 'resetOn', 'boundaryResetOn', 'boundaryResetOnHint', 'h-7 font-mono text-[11px]']
] as const

describe('boundary section page', () => {
  it('compose the section from stack, switch, text and input parts', () => {
    /** Section root. */
    const section = findNode(EDITOR_PAGE, 'boundary-editor')
    expect([section?.when, section?.data, section?.props, shapeOf(section)]).toEqual([
      view('hasNode'),
      { testid: 'boundary-section' },
      { gap: '2' },
      [
        'shadcn:stack',
        'rounded-md border border-border bg-card p-2 text-xs',
        [
          ['shadcn:switch', 'text-[11px] font-medium', []],
          [
            'shadcn:stack',
            undefined,
            FIELDS.map(([, , , , font]) => [
              'shadcn:stack',
              undefined,
              [
                ['shadcn:text', 'text-[10px] text-muted-foreground', []],
                ['shadcn:input', font, []]
              ]
            ])
          ]
        ]
      ]
    ])
  })

  it('wire the switch to add or remove the boundary at once and drop unwritten text', () => {
    /** Boundary switch. */
    const toggle = findNode(EDITOR_PAGE, 'boundary-toggle')
    expect([toggle?.props, toggle?.bind, toggle?.on]).toEqual([
      { size: 'sm', testId: 'boundary-toggle', label: { $t: 'studio:boundaryEnabled' } },
      { checked: view('enabled'), disabled: READ_ONLY },
      {
        change: {
          steps: [
            {
              effect: 'patch-node',
              args: { op: 'boundary', boundary: view('toggledBoundary'), immediate: true }
            },
            { set: { store: 'ui', select: 'boundaryDraft' }, value: NO_DRAFT }
          ]
        }
      }
    ])
  })

  it('show the fields only on a boundary, keep typed text and write it when left', () => {
    expect([
      findNode(EDITOR_PAGE, 'boundary-fields')?.when,
      findNode(EDITOR_PAGE, 'boundary-fields')?.props,
      ...FIELDS.map(([id, field, label, hint]) => {
        /** Field input. */
        const input = findNode(EDITOR_PAGE, `boundary-${id}-input`)
        return [
          findNode(EDITOR_PAGE, `boundary-${id}-field`)?.props,
          findNode(EDITOR_PAGE, `boundary-${id}-label`)?.props,
          [input?.aria, input?.props, input?.bind, input?.on],
          [field, label, hint]
        ]
      })
    ]).toEqual([
      view('enabled'),
      { gap: '1.5' },
      ...FIELDS.map(([id, field, label, hint]) => [
        { gap: '1' },
        { variant: 'inherit', text: { $t: `studio:${label}` } },
        [
          { label: { $t: `studio:${label}` } },
          { testId: `boundary-${id}-input`, placeholder: { $t: `studio:${hint}` } },
          { value: view(`${field}Value`), disabled: READ_ONLY },
          {
            change: {
              steps: [
                {
                  set: { store: 'ui', select: 'boundaryDraft' },
                  value: { nodeId: view('nodeId'), field, text: { $event: true } }
                }
              ]
            },
            blur: {
              steps: [
                {
                  when: view('draftChanged'),
                  effect: 'patch-node',
                  args: { op: 'boundary', boundary: view('draftBoundary') }
                },
                { set: { store: 'ui', select: 'boundaryDraft' }, value: NO_DRAFT }
              ]
            }
          }
        ],
        [field, label, hint]
      ])
    ])
  })
})

describe('boundary section text', () => {
  it('names each field hint in both languages', () => {
    expect(
      (['zh', 'en'] as const).map((locale) =>
        FIELDS.map(([, , , hint]) => typeof studioMessages[locale][hint])
      )
    ).toEqual([
      ['string', 'string', 'string'],
      ['string', 'string', 'string']
    ])
  })
})
