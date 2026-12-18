/**
 * The inline behaviour code panel is composed in `pages/editor.json` from shadcn stack, text,
 * link-button and button parts around the `studio:code-editor` leaf. The text being edited lives in
 * the behaviour store: the editor writes it, save sends it, and revert puts the saved source back
 * and clears the refusal. The behaviour view localizes the refusal and says when saving is not
 * possible.
 */
import { describe, expect, it } from 'vitest'
import { computeBehaviourView } from '../metadata/derives/behaviour-view.ts'
import { studioMessages } from '../metadata/messages/studio.ts'
import type { IBehaviourState } from '../metadata/stores/behaviour.ts'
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

/** Binding of behaviour view field `select`. */
function view(select: string) {
  return { derive: 'behaviour-view', select }
}

/** Binding of behaviour store field `select`. */
function store(select: string) {
  return { store: 'behaviour', select }
}

/** Behaviour view of `behaviour` in `locale`, in a project that is `readOnly` or not. */
function behaviourView(behaviour: IBehaviourState, locale: 'en' | 'zh', readOnly = false) {
  return computeBehaviourView({
    behaviour,
    project: {
      projectId: 'p',
      projects: [{ id: 'p', name: 'P', readOnly }] as never,
      state: undefined
    },
    ui: { locale }
  })
}

/** Unit with a loaded source. */
const LOADED: IBehaviourState = {
  open: true,
  kind: 'effect',
  id: 'load-orders',
  label: '加载订单列表',
  source: 'x\n',
  draft: 'y\n'
}

describe('behaviour panel view', () => {
  it('names the editor by the unit and allows saving a loaded source', () => {
    expect([
      behaviourView(LOADED, 'zh'),
      behaviourView({ ...LOADED, label: undefined }, 'en').editorLabel
    ]).toEqual([
      { editorLabel: '加载订单列表', hasError: false, errorText: '', saveDisabled: false },
      'load-orders'
    ])
  })

  it('blocks saving without a source or in a read-only project', () => {
    expect([
      behaviourView({ ...LOADED, source: undefined }, 'en').saveDisabled,
      behaviourView(LOADED, 'en', true).saveDisabled
    ]).toEqual([true, true])
  })

  it('says a refusal in the UI language and hides it once cleared', () => {
    /** Syntax refusal as the server reports it. */
    const error = { code: 'PARSE_FAILED', message: 'x.ts: Unexpected token (line 3, column 31)' }
    /** Refused and cleared views. */
    const [refused, cleared] = [
      behaviourView({ ...LOADED, error }, 'zh'),
      behaviourView({ ...LOADED, error: null }, 'zh')
    ]
    expect([refused.hasError, refused.errorText, cleared.hasError, cleared.errorText]).toEqual([
      true,
      expect.stringContaining('3'),
      false,
      ''
    ])
    expect(refused.errorText).toMatch(/\p{Script=Han}/u)
  })
})

describe('behaviour panel page', () => {
  it('compose the panel from stack, text, link, button and code editor parts', () => {
    /** Panel root. */
    const panel = findNode(EDITOR_PAGE, 'behaviour-code-panel')
    expect([panel?.when, panel?.data, panel?.props, shapeOf(panel)]).toEqual([
      { $eq: [{ store: 'ui', select: 'tab' }, 'behaviour'] },
      { testid: 'behaviour-code' },
      { gap: '2' },
      [
        'shadcn:stack',
        'min-w-0 max-w-full',
        [
          [
            'shadcn:stack',
            'min-w-0',
            [
              ['shadcn:text', 'text-xs font-medium', []],
              ['shadcn:text', 'min-w-0 flex-1 truncate font-mono text-[11px]', []],
              ['shadcn:link-button', 'shrink-0 text-[11px]', []]
            ]
          ],
          [
            'shadcn:stack',
            undefined,
            [
              ['shadcn:text', 'text-[10px] text-muted-foreground', []],
              [
                'shadcn:text',
                'max-h-24 overflow-auto whitespace-pre-wrap rounded bg-muted/50 p-1.5 font-mono text-[10px]',
                []
              ]
            ]
          ],
          ['studio:code-editor', undefined, []],
          ['shadcn:text', 'text-[11px] text-destructive', []],
          [
            'shadcn:stack',
            undefined,
            [
              ['shadcn:button', undefined, []],
              ['shadcn:button', undefined, []]
            ]
          ]
        ]
      ]
    ])
  })

  it('wire the path, VS Code link and context type to the open unit', () => {
    /** Header and type nodes. */
    const [title, path, link, typesLabel, types] = [
      'behaviour-title',
      'behaviour-path',
      'behaviour-vscode',
      'behaviour-types-label',
      'behaviour-types'
    ].map((id) => findNode(EDITOR_PAGE, id))
    expect([
      title?.props,
      [path?.data, path?.props, path?.bind],
      [link?.props, link?.bind],
      typesLabel?.props,
      [types?.data, types?.props, types?.bind]
    ]).toEqual([
      { variant: 'inherit', text: { $t: 'studio:behaviourTitle' } },
      [{ testid: 'behaviour-code-path' }, { variant: 'inherit' }, { text: store('path') }],
      [
        {
          variant: 'link',
          size: 'xs',
          testId: 'behaviour-open-vscode',
          label: { $t: 'studio:behaviourOpenVscode' }
        },
        { href: store('sourceUrl') }
      ],
      { variant: 'inherit', text: { $t: 'studio:behaviourTypes' } },
      [{ testid: 'behaviour-code-types' }, { variant: 'inherit' }, { text: store('types') }]
    ])
  })

  it('wire the editor, the refusal and the save and revert buttons to the edited text', () => {
    /** Editor, refusal and buttons. */
    const [editor, error, save, revert] = [
      'behaviour-editor',
      'behaviour-error',
      'behaviour-save',
      'behaviour-revert'
    ].map((id) => findNode(EDITOR_PAGE, id))
    expect([
      [editor?.props, editor?.bind, editor?.on],
      [error?.when, error?.aria, error?.data, error?.props, error?.bind],
      [save?.props, save?.bind, save?.on],
      [revert?.props, revert?.on]
    ]).toEqual([
      [
        { testId: 'behaviour-code-editor' },
        {
          value: store('draft'),
          label: view('editorLabel'),
          readOnly: { derive: 'toolbar-view', select: 'readOnly' }
        },
        {
          change: {
            steps: [{ set: { store: 'behaviour', select: 'draft' }, value: { $event: true } }]
          }
        }
      ],
      [
        view('hasError'),
        { role: 'alert' },
        { testid: 'behaviour-code-error' },
        { variant: 'inherit' },
        { text: view('errorText') }
      ],
      [
        { size: 'xs', testId: 'behaviour-code-save', label: { $t: 'studio:behaviourSave' } },
        { disabled: view('saveDisabled') },
        {
          press: {
            steps: [{ effect: 'save-behaviour-code', args: { source: store('draft') } }]
          }
        }
      ],
      [
        {
          size: 'xs',
          variant: 'outline',
          testId: 'behaviour-code-revert',
          label: { $t: 'studio:behaviourRevert' }
        },
        {
          press: {
            steps: [
              { set: { store: 'behaviour', select: 'error' }, value: null },
              { set: { store: 'behaviour', select: 'draft' }, value: store('source') }
            ]
          }
        }
      ]
    ])
  })
})

describe('behaviour panel text', () => {
  it('names the panel parts in both languages', () => {
    /** Message keys the panel reads. */
    const keys = [
      'behaviourTitle',
      'behaviourTypes',
      'behaviourOpenVscode',
      'behaviourSave',
      'behaviourRevert'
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
