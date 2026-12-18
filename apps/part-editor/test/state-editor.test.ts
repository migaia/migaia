/**
 * The interaction states editor of the inspector appearance section is composed in
 * `pages/editor.json` from shadcn stack, button, text, select and switch parts. The state tab the
 * user picked lives in the UI store with the node it belongs to; the state view lists the states
 * the selected part supports, the style tokens and prop override of the active state, and the
 * canvas preview toggle.
 */
import { describe, expect, it } from 'vitest'
import { computeSelectionDepth } from '../metadata/derives/selection-depth.ts'
import { computeStateView } from '../metadata/derives/state-view.ts'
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

/** Id, part and class of every node in the subtree, nested like the tree. */
function shapeOf(node: IPageNode | undefined): unknown {
  return [node?.id, node?.part, node?.className, (node?.children ?? []).map((c) => shapeOf(c))]
}

/** The editor page node tree. */
const EDITOR_PAGE: unknown = JSON.parse(
  readComposed(new URL('../metadata/pages/editor.json', import.meta.url))
)

/** Project with a button part supporting three states and a plain text part. */
const STATE = {
  units: [
    {
      kind: 'part',
      id: 'shadcn:button',
      path: 'plugins/shadcn/button',
      config: { kind: 'part', props: {}, states: ['hover', 'focus', 'disabled'] }
    },
    { kind: 'part', id: 'shadcn:text', path: 'plugins/shadcn/text', config: { kind: 'part' } }
  ],
  storeShapes: {}
} as unknown as IState

/** Page with a styled button and a text. */
const PAGE = {
  id: 'orders',
  root: {
    id: 'root',
    part: 'shadcn:stack',
    children: [
      {
        id: 'reload',
        part: 'shadcn:button',
        states: {
          hover: { style: { opacity: '0.5' } },
          disabled: { style: { outline: '1px solid var(--danger)' }, props: { disabled: true } }
        }
      },
      { id: 'title', part: 'shadcn:text' },
      {
        id: 'custom',
        part: 'shadcn:button',
        states: { hover: { style: { opacity: '0.45', outline: '1px dashed red' } } }
      }
    ]
  }
} as unknown as IPage

/** UI fields the view reads. */
type IStateUi = {
  readonly locale?: 'en' | 'zh'
  readonly previewState?: string
  readonly stateTab?: { nodeId: string; state: string }
}

/** State view of node `selected` with UI fields `ui`, read-only or not. */
function stateView(selected: string | undefined, ui: IStateUi = {}, readOnly = false) {
  return computeStateView({
    draft: { page: PAGE, selected },
    project: {
      projectId: 'p',
      projects: [{ id: 'p', name: 'P', readOnly }] as never,
      state: STATE
    },
    ui: {
      locale: ui.locale ?? 'en',
      previewState: ui.previewState ?? '',
      stateTab: ui.stateTab ?? { nodeId: '', state: '' }
    }
  })
}

describe('state view', () => {
  it('starts with no picked tab', () => {
    expect(uiInitial.stateTab).toEqual({ nodeId: '', state: '' })
  })

  it('shows nothing without a node and offers hover on a part that declares no states', () => {
    /** Views without a node and of a part without declared states. */
    const [none, plain] = [stateView(undefined), stateView('title')]
    expect([
      [none.hasStates, none.tabs],
      [plain.hasStates, plain.tabs.map((tab) => tab.value), plain.activeState]
    ]).toEqual([
      [false, []],
      [true, ['hover'], 'hover']
    ])
  })

  it('opens the first supported state with its style tokens and the preview off', () => {
    /** View of the button. */
    const view = stateView('reload')
    expect([
      view.nodeId,
      view.tabs,
      [view.activeState, view.opacity, view.background, view.outline],
      [view.showDisabledProp, view.disabledChecked],
      [view.previewing, view.previewVariant, view.previewLabel, view.previewNext, view.readOnly]
    ]).toEqual([
      'reload',
      [
        {
          key: 'hover',
          value: 'hover',
          label: 'Hover',
          testId: 'state-tab-hover',
          selected: true,
          variant: 'secondary'
        },
        {
          key: 'focus',
          value: 'focus',
          label: 'Focus',
          testId: 'state-tab-focus',
          selected: false,
          variant: 'outline'
        },
        {
          key: 'disabled',
          value: 'disabled',
          label: 'Disabled',
          testId: 'state-tab-disabled',
          selected: false,
          variant: 'outline'
        }
      ],
      ['hover', '0.5', '__unset__', '__unset__'],
      [false, false],
      [false, 'outline', 'Preview state', 'hover', false]
    ])
  })

  it('opens the tab picked for this node and ignores a tab picked for another node', () => {
    /** Views with the disabled tab picked here and on another node. */
    const [here, elsewhere] = [
      stateView('reload', { stateTab: { nodeId: 'reload', state: 'disabled' } }),
      stateView('reload', { stateTab: { nodeId: 'other', state: 'disabled' } })
    ]
    expect([
      [here.activeState, here.outline, here.showDisabledProp, here.disabledChecked],
      elsewhere.activeState
    ]).toEqual([['disabled', '1px solid var(--danger)', true, true], 'hover'])
  })

  it('offers localized style tokens and turns off the preview of the active state', () => {
    /** Chinese view previewing hover. */
    const view = stateView('reload', { locale: 'zh', previewState: 'hover' }, true)
    expect([
      view.opacityOptions.map((o) => o.value),
      view.opacityOptions[0]?.label,
      view.backgroundOptions.map((o) => o.value),
      view.outlineOptions.map((o) => o.value),
      [view.previewing, view.previewVariant, view.previewLabel, view.previewNext, view.readOnly]
    ]).toEqual([
      ['__unset__', '1', '0.8', '0.6', '0.5', '0.3'],
      '默认',
      ['__unset__', 'var(--surface-2)', 'var(--accent-soft)'],
      ['__unset__', '2px solid var(--accent)', '1px solid var(--danger)'],
      [true, 'default', '退出状态预览', '', true]
    ])
  })

  it('keeps a style value that is not a token as an extra choice', () => {
    /** View of a node whose hover state uses hand-written values. */
    const view = stateView('custom')
    expect([
      view.opacity,
      view.opacityOptions.at(-1),
      view.opacityOptions.length,
      view.outline,
      view.outlineOptions.at(-1),
      view.backgroundOptions.length
    ]).toEqual([
      '0.45',
      { value: '0.45', label: '0.45' },
      7,
      '1px dashed red',
      { value: '1px dashed red', label: '1px dashed red' },
      3
    ])
  })

  it('leaves the state fields to the state view', () => {
    expect(
      Object.keys(
        computeSelectionDepth({
          draft: { page: PAGE, selected: 'reload' },
          project: { state: STATE },
          ui: uiInitial
        })
      )
    ).not.toContain('supportedStates')
  })
})

/** Binding of state view field `select`. */
function view(select: string) {
  return { derive: 'state-view', select }
}

/** Template row field `field`. */
function item(field: string) {
  return { $item: field }
}

/** Read-only binding. */
const READ_ONLY = view('readOnly')

/** Style select field: label, select, trigger and option template. */
function fieldShape(name: string) {
  return [
    `state-${name}-field`,
    'shadcn:stack',
    'min-w-0 flex-1',
    [
      [`state-${name}-label`, 'shadcn:text', 'text-[10px] text-muted-foreground', []],
      [
        `state-${name}-select`,
        'shadcn:select',
        undefined,
        [
          [`state-${name}-trigger`, 'shadcn:select-trigger', 'h-7 min-w-0 text-xs', []],
          [
            `state-${name}-options`,
            'shadcn:select-content',
            undefined,
            [[`state-${name}-option`, 'shadcn:select-item', 'text-xs', []]]
          ]
        ]
      ]
    ]
  ]
}

/** Style select fields: id fragment, view field, style key, trigger test id and label key. */
const FIELDS = [
  ['opacity', 'opacity', 'opacity', 'state-style-opacity', 'stateStyleOpacity'],
  ['bg', 'background', 'backgroundColor', 'state-style-bg', 'stateStyleBg'],
  ['outline', 'outline', 'outline', 'state-style-outline', 'stateStyleBorder']
] as const

describe('state editor page', () => {
  it('compose the editor from stack, button, text, select and switch parts', () => {
    expect([
      findNode(EDITOR_PAGE, 'state-editor')?.when,
      findNode(EDITOR_PAGE, 'state-editor')?.props,
      shapeOf(findNode(EDITOR_PAGE, 'state-editor'))
    ]).toEqual([
      view('hasStates'),
      { gap: '2' },
      [
        'state-editor',
        'shadcn:stack',
        'min-w-0',
        [
          [
            'state-tabs',
            'shadcn:stack',
            undefined,
            [['state-tab', 'shadcn:button', 'h-6 px-2 text-[10px]', []]]
          ],
          fieldShape('opacity'),
          [
            'state-surface-row',
            'shadcn:stack',
            'min-w-0',
            [fieldShape('bg'), fieldShape('outline')]
          ],
          ['state-disabled-prop', 'shadcn:switch', 'text-[11px] text-muted-foreground', []],
          ['state-preview', 'shadcn:button', 'h-7 w-full text-xs', []]
        ]
      ]
    ])
  })

  it('wire one tab per supported state to pick it for the node and stop the preview', () => {
    /** Tab list and tab. */
    const [tabs, tab] = ['state-tabs', 'state-tab'].map((id) => findNode(EDITOR_PAGE, id))
    expect([
      [tabs?.aria, tabs?.props, tabs?.template],
      [tab?.aria, tab?.props, tab?.on]
    ]).toEqual([
      [
        { role: 'tablist' },
        { direction: 'row', gap: '1', wrap: true },
        { rows: view('tabs'), itemKey: 'key' }
      ],
      [
        { role: 'tab', selected: item('selected') },
        { size: 'xs', label: item('label'), variant: item('variant'), testId: item('testId') },
        {
          press: {
            steps: [
              {
                set: { store: 'ui', select: 'stateTab' },
                value: { nodeId: view('nodeId'), state: item('value') }
              },
              { set: { store: 'ui', select: 'previewState' }, value: '' }
            ]
          }
        }
      ]
    ])
  })

  it('wire each style select to set or clear its token on the active state', () => {
    expect(
      FIELDS.map(([id]) =>
        [
          `state-${id}-field`,
          `state-${id}-label`,
          `state-${id}-select`,
          `state-${id}-trigger`,
          `state-${id}-options`,
          `state-${id}-option`
        ].map((nodeId) => findNode(EDITOR_PAGE, nodeId))
      ).map(([field, label, select, trigger, options, option]) => [
        field?.props,
        label?.props,
        [select?.bind, select?.on],
        [trigger?.aria, trigger?.props],
        options?.template,
        option?.props
      ])
    ).toEqual(
      FIELDS.map(([, field, key, testId, text]) => [
        { gap: '1' },
        { variant: 'inherit', text: { $t: `studio:${text}` } },
        [
          { value: view(field), disabled: READ_ONLY },
          {
            change: {
              steps: [
                {
                  when: { $eq: [{ $event: true }, '__unset__'] },
                  effect: 'apply-state',
                  args: { state: view('activeState'), tokens: { [key]: null } }
                },
                {
                  when: { $ne: [{ $event: true }, '__unset__'] },
                  effect: 'apply-state',
                  args: { state: view('activeState'), tokens: { [key]: { $event: true } } }
                }
              ]
            }
          }
        ],
        [
          { label: { $t: `studio:${text}` } },
          { size: 'sm', testId, placeholder: { $t: 'studio:layoutUnset' } }
        ],
        { rows: view(`${field}Options`), itemKey: 'value' },
        { value: item('value'), text: item('label') }
      ])
    )
  })

  it('wire the disabled prop switch and the preview toggle', () => {
    /** Switch, preview button and surface row. */
    const [toggle, preview, row] = [
      'state-disabled-prop',
      'state-preview',
      'state-surface-row'
    ].map((id) => findNode(EDITOR_PAGE, id))
    expect([
      row?.props,
      [toggle?.when, toggle?.props, toggle?.bind, toggle?.on],
      [preview?.aria, preview?.props, preview?.bind, preview?.on]
    ]).toEqual([
      { direction: 'row', gap: '1.5' },
      [
        view('showDisabledProp'),
        { size: 'sm', label: { $t: 'studio:stateDisabledProp' } },
        { checked: view('disabledChecked'), disabled: READ_ONLY },
        {
          change: {
            steps: [
              {
                effect: 'apply-state',
                args: { state: view('activeState'), props: { disabled: { $event: true } } }
              }
            ]
          }
        }
      ],
      [
        { pressed: view('previewing') },
        { size: 'sm', testId: 'state-preview' },
        { variant: view('previewVariant'), label: view('previewLabel'), disabled: READ_ONLY },
        {
          press: {
            steps: [{ set: { store: 'ui', select: 'previewState' }, value: view('previewNext') }]
          }
        }
      ]
    ])
  })
})

describe('state editor text', () => {
  it('names every state, token and control in both languages', () => {
    /** Message keys the editor reads. */
    const keys = [
      'stateHover',
      'stateFocus',
      'stateDisabled',
      'stateLoading',
      'stateEmpty',
      'stateStyleOpacity',
      'layoutUnset',
      'stateOpacity100',
      'stateOpacity80',
      'stateOpacity60',
      'stateOpacity50',
      'stateOpacity30',
      'stateStyleBg',
      'stateBgMuted',
      'stateBgAccent',
      'stateStyleBorder',
      'stateRingPrimary',
      'stateBorderDestructive',
      'stateDisabledProp',
      'statePreviewOn',
      'statePreviewOff'
    ]
    expect(
      (['zh', 'en'] as const).map((locale) =>
        keys.filter(
          (key) => typeof (studioMessages[locale] as Record<string, unknown>)[key] !== 'string'
        )
      )
    ).toEqual([[], []])
  })
})
