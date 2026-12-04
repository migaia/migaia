/**
 * The advanced section model generators are composed in `pages/editor.json` from shadcn stack,
 * text, select and button parts. The picked model lives in the UI store and falls back to the first
 * model; the buttons generate a form or map table columns from it through apply-expressive. The
 * section shows only while the project has a model. The studio part it replaces also drew a named
 * slot select with a save-as-fragment button and a VS Code link: the page never handled the save
 * event nor bound the link's paths, so neither did anything and both are gone.
 */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { computeModelGeneratorView } from '../metadata/derives/model-generator-view.ts'
import { initial as uiInitial } from '../metadata/stores/ui.ts'

/** Loose metadata node shape read from page JSON. */
type IPageNode = {
  readonly id?: string
  readonly part?: string
  readonly className?: string
  readonly aria?: Readonly<Record<string, unknown>>
  readonly template?: Readonly<Record<string, unknown>>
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
  readFileSync(new URL('../metadata/pages/editor.json', import.meta.url), 'utf8')
)

/** Binding of model generator view field `select`. */
function view(select: string) {
  return { derive: 'model-generator-view', select }
}

/** Read-only binding. */
const READ_ONLY = { derive: 'toolbar-view', select: 'readOnly' }

/** Generator view over project units and a picked model. */
function generatorView(units: readonly { kind: string; id: string }[], picked: string) {
  return computeModelGeneratorView({
    project: { state: { units } as never },
    ui: { generatorModel: picked }
  })
}

describe('model generators', () => {
  it('starts with no picked model', () => {
    expect(uiInitial.generatorModel).toBe('')
  })

  it('lists the models and falls back to the first one', () => {
    /** Units with two models and a store. */
    const units = [
      { kind: 'model', id: 'order' },
      { kind: 'store', id: 'cart' },
      { kind: 'model', id: 'customer' }
    ]
    expect([
      generatorView(units, ''),
      generatorView(units, 'customer').generatorModel,
      generatorView([], '')
    ]).toEqual([
      {
        hasModels: true,
        generatorModel: 'order',
        modelOptions: [
          { id: 'order', label: 'order' },
          { id: 'customer', label: 'customer' }
        ]
      },
      'customer',
      { hasModels: false, generatorModel: '', modelOptions: [] }
    ])
  })

  it('compose the section from stack, text, select and button parts', () => {
    /** Section root. */
    const section = findNode(EDITOR_PAGE, 'advanced-tools-panel')
    expect([section?.when, section?.props, shapeOf(section)]).toEqual([
      view('hasModels'),
      { gap: '1.5' },
      [
        'shadcn:stack',
        'min-w-0 border-t border-border/70 pt-2',
        [
          ['shadcn:text', 'font-medium text-foreground', []],
          [
            'shadcn:stack',
            undefined,
            [
              [
                'shadcn:select',
                undefined,
                [
                  ['shadcn:select-trigger', 'h-7 min-w-0 flex-1 text-xs', []],
                  ['shadcn:select-content', undefined, [['shadcn:select-item', undefined, []]]]
                ]
              ],
              ['shadcn:button', 'h-7 px-2 text-xs', []],
              ['shadcn:button', 'h-7 px-2 text-xs', []]
            ]
          ]
        ]
      ]
    ])
  })

  it('wire the model pick to the UI store and the buttons to apply-expressive', () => {
    /** Model select, its trigger, option list and the two buttons. */
    const [select, trigger, list, form, columns] = [
      'generator-model',
      'generator-model-trigger',
      'generator-model-list',
      'generator-form',
      'generator-columns'
    ].map((id) => findNode(EDITOR_PAGE, id))
    /** Press steps running apply-expressive `op` on the picked model. */
    const press = (op: string) => ({
      press: {
        steps: [
          {
            effect: 'apply-expressive',
            args: { op, payload: { modelId: view('generatorModel') } }
          }
        ]
      }
    })
    expect([
      findNode(EDITOR_PAGE, 'generator-title')?.props,
      [select?.bind, select?.on],
      [trigger?.aria, trigger?.props],
      [list?.template, list?.children?.[0]?.bind],
      [form?.props, form?.bind, form?.on],
      [columns?.props, columns?.bind, columns?.on]
    ]).toEqual([
      { variant: 'inherit', text: { $t: 'studio:modelGenerators' } },
      [
        { value: view('generatorModel'), disabled: READ_ONLY },
        {
          change: {
            steps: [{ set: { store: 'ui', select: 'generatorModel' }, value: { $event: true } }]
          }
        }
      ],
      [{ label: { $t: 'studio:ariaTargetModel' } }, { size: 'sm' }],
      [
        { rows: view('modelOptions'), itemKey: 'id' },
        { value: { $item: 'id' }, text: { $item: 'label' } }
      ],
      [
        { size: 'sm', variant: 'outline', label: { $t: 'studio:generateForm' } },
        { disabled: READ_ONLY },
        press('generateForm')
      ],
      [
        { size: 'sm', variant: 'outline', label: { $t: 'studio:mapColumns' } },
        { disabled: READ_ONLY },
        press('mapColumns')
      ]
    ])
  })
})
