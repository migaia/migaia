/**
 * The presets page form is composed in `pages/presets.json` from shadcn stack, text, input, badge,
 * button, card and textarea parts. The typed preset name and block texts live in the presets store:
 * a block is parsed and previewed only when its apply button is pressed, an invalid block keeps its
 * text and shows why, and loading or switching a preset drops every unwritten text.
 */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { computePresetsView } from '../metadata/derives/presets-view.ts'
import { applyPresetBlock } from '../metadata/effects/apply-preset-block.ts'
import { loadPresets } from '../metadata/effects/load-presets.ts'
import { presetBlockDraft } from '../metadata/effects/preset-block-draft.ts'
import { DEFAULT_ECOMMERCE_PRESET, PRESET_BLOCK_KEYS } from '../metadata/helpers/preset-ops.ts'
import { studioMessages } from '../metadata/messages/studio.ts'
import { initial as presetsInitial, type IPresetsState } from '../metadata/stores/presets.ts'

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
  readonly data?: Readonly<Record<string, unknown>>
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

/** The presets page node tree. */
const PRESETS_PAGE: unknown = JSON.parse(
  readFileSync(new URL('../metadata/pages/presets.json', import.meta.url), 'utf8')
)

/** Binding of presets view field `select`. */
function view(select: string) {
  return { derive: 'presets-view', select }
}

/** Presets store with typed texts `patch` over the initial state. */
function presetsWith(patch: Partial<IPresetsState> = {}): IPresetsState {
  return { ...presetsInitial, ...patch }
}

/** Calls the dev server received. */
type ICall = { readonly op: string; readonly args: unknown }

/** Effect context over `presets`, in UI locale `locale`, recording dev server calls in `calls`. */
function fakeContext(detail: unknown, presets: IPresetsState, calls: ICall[], locale = 'en') {
  return {
    detail,
    stores: {
      presets: new FakeStore(presets),
      ui: new FakeStore({ locale })
    },
    resources: {
      'dev-server': {
        savePreset: async (args: unknown) => {
          calls.push({ op: 'savePreset', args })
          return { ok: true, files: [] }
        },
        listPresets: async () => {
          calls.push({ op: 'listPresets', args: {} })
          return {
            presets: [{ id: 'minimal-app', name: 'Minimal App', spec: DEFAULT_ECOMMERCE_PRESET }]
          }
        }
      }
    }
  }
}

/** No preset name typed. */
const NO_NAME = { edited: false, text: '' }

describe('preset form view', () => {
  it('starts with no typed name, block text or error', () => {
    expect([
      presetsInitial.nameDraft,
      presetsInitial.blockDrafts,
      presetsInitial.blockErrors
    ]).toEqual([NO_NAME, {}, {}])
  })

  it('shows the typed name and saves the draft under it', () => {
    /** View before and after a name is typed. */
    const [saved, typed] = [
      computePresetsView({ presets: presetsWith(), ui: { locale: 'en' } }),
      computePresetsView({
        presets: presetsWith({ nameDraft: { edited: true, text: '' } }),
        ui: { locale: 'en' }
      })
    ]
    expect([
      [saved.presetId, saved.nameValue, saved.namedDraft],
      [typed.nameValue, typed.namedDraft.name]
    ]).toEqual([
      [DEFAULT_ECOMMERCE_PRESET.id, DEFAULT_ECOMMERCE_PRESET.name, DEFAULT_ECOMMERCE_PRESET],
      ['', '']
    ])
  })

  it('lists one card per block with its typed text, error and local title and summary', () => {
    /** Chinese view with typed `vite` text that failed to parse. */
    const rows = computePresetsView({
      presets: presetsWith({ blockDrafts: { vite: '{' }, blockErrors: { vite: 'bad' } }),
      ui: { locale: 'zh' }
    }).blockRows
    /** Chinese studio messages. */
    const zh = studioMessages.zh
    /** Saved `git` block. */
    const git = DEFAULT_ECOMMERCE_PRESET.blocks.git
    expect([rows.map((row) => row.key), rows[2], rows[7]]).toEqual([
      PRESET_BLOCK_KEYS,
      expect.objectContaining({
        key: 'vite',
        title: zh.presetTitleVite,
        outputFile: 'vite.config.ts',
        summary: zh.presetSummaryVite,
        text: '{',
        error: 'bad',
        hasError: true,
        cardTestId: 'preset-block-vite',
        inputTestId: 'preset-block-input-vite',
        applyLabel: `${zh.presetApplyPrefix} vite`
      }),
      expect.objectContaining({
        key: 'git',
        title: zh.presetTitleGit,
        summary: zh.presetSummaryGit,
        version: `v${String(git.version)}`,
        text: JSON.stringify(git, null, 2),
        error: '',
        hasError: false
      })
    ])
  })
})

describe('preset form effects', () => {
  it('keeps typed block text and drops the error of that block only', async () => {
    /** Context with errors on two blocks. */
    const ctx = fakeContext(
      { key: 'vite', text: '{"version":"2"}' },
      presetsWith({ blockErrors: { vite: 'bad', git: 'bad' } }),
      []
    )
    await presetBlockDraft(ctx as never)
    /** Presets after typing. */
    const presets = ctx.stores.presets.get()
    expect([presets.blockDrafts, presets.blockErrors]).toEqual([
      { vite: '{"version":"2"}' },
      { git: 'bad' }
    ])
  })

  it('refuses a block that is not a JSON object and keeps its text', async () => {
    /** Dev server calls. */
    const calls: ICall[] = []
    /** Contexts applying broken JSON and an array. */
    const [broken, list] = [
      fakeContext({ key: 'vite' }, presetsWith({ blockDrafts: { vite: '{' } }), calls),
      fakeContext({ key: 'git' }, presetsWith({ blockDrafts: { git: '[1]' } }), calls, 'zh')
    ]
    await applyPresetBlock(broken as never)
    await applyPresetBlock(list as never)
    expect([
      [broken.stores.presets.get().blockDrafts, broken.stores.presets.get().blockErrors.vite],
      [list.stores.presets.get().blockDrafts, list.stores.presets.get().blockErrors],
      calls
    ]).toEqual([
      [{ vite: '{' }, expect.any(String)],
      [{ git: '[1]' }, { git: studioMessages.zh.presetBlockMustBeObject }],
      []
    ])
    expect(broken.stores.presets.get().blockErrors.vite).not.toBe('')
  })

  it('previews a valid block under the typed name and drops its text and error', async () => {
    /** Dev server calls. */
    const calls: ICall[] = []
    /** Context applying `vite` with a typed name. */
    const ctx = fakeContext(
      { key: 'vite' },
      presetsWith({
        nameDraft: { edited: true, text: 'Shop' },
        blockDrafts: { vite: '{"version":"2.0.0"}', git: '{' },
        blockErrors: { vite: 'old', git: 'bad' }
      }),
      calls
    )
    await applyPresetBlock(ctx as never)
    /** Spec the preview carries. */
    const spec = {
      ...DEFAULT_ECOMMERCE_PRESET,
      name: 'Shop',
      blocks: { ...DEFAULT_ECOMMERCE_PRESET.blocks, vite: { version: '2.0.0' } }
    }
    /** Presets after the apply. */
    const presets = ctx.stores.presets.get()
    expect([calls, presets.draft, presets.blockDrafts, presets.blockErrors]).toEqual([
      [{ op: 'savePreset', args: { id: spec.id, spec, previewOnly: true } }],
      spec,
      { git: '{' },
      { git: 'bad' }
    ])
  })

  it('drops every unwritten text when a confirmed preset load runs', async () => {
    /** Context with typed name, text and error. */
    const ctx = fakeContext(
      { id: 'minimal-app', force: true },
      presetsWith({
        nameDraft: { edited: true, text: 'Shop' },
        blockDrafts: { vite: '{' },
        blockErrors: { vite: 'bad' }
      }),
      []
    )
    await loadPresets(ctx as never)
    /** Presets after loading. */
    const presets = ctx.stores.presets.get()
    expect([presets.nameDraft, presets.blockDrafts, presets.blockErrors]).toEqual([NO_NAME, {}, {}])
  })
})

describe('preset form page', () => {
  it('compose the form from stack, text, input, badge, button, card and textarea parts', () => {
    /** Form root. */
    const form = findNode(PRESETS_PAGE, 'presets-form')
    expect([form?.data, form?.props, shapeOf(form)]).toEqual([
      { testid: 'preset-block-form' },
      { gap: '4' },
      [
        'shadcn:stack',
        undefined,
        [
          [
            'shadcn:stack',
            'rounded-md border border-border bg-card p-3',
            [
              [
                'shadcn:stack',
                'flex-1',
                [
                  ['shadcn:text', 'text-xs font-medium text-muted-foreground', []],
                  ['shadcn:input', 'h-8 text-xs', []]
                ]
              ],
              ['shadcn:badge', 'h-8 px-2.5 font-mono text-[11px]', []],
              ['shadcn:button', undefined, []]
            ]
          ],
          [
            'shadcn:stack',
            'grid grid-cols-1 gap-4 xl:grid-cols-2',
            [
              [
                'shadcn:card',
                'gap-2 py-2.5',
                [
                  [
                    'shadcn:card-header',
                    'flex flex-row items-center justify-between px-3 py-0',
                    [
                      [
                        'shadcn:stack',
                        undefined,
                        [
                          ['shadcn:card-title', 'text-xs font-semibold', []],
                          ['shadcn:badge', 'font-mono text-[10px]', []]
                        ]
                      ],
                      ['shadcn:badge', 'font-mono text-[10px]', []]
                    ]
                  ],
                  [
                    'shadcn:card-content',
                    'flex flex-col gap-2 px-3 py-0',
                    [
                      ['shadcn:text', 'text-[11px] text-muted-foreground', []],
                      ['shadcn:textarea', 'font-mono text-[11px] leading-snug', []],
                      ['shadcn:text', 'font-mono text-[11px] text-destructive', []],
                      ['shadcn:stack', undefined, [['shadcn:button', 'rounded-[6px]', []]]]
                    ]
                  ]
                ]
              ]
            ]
          ]
        ]
      ]
    ])
  })

  it('wire the name, the save button and the preset id', () => {
    /** Name field, its label, the id badge and the save button. */
    const [label, input, badge, save] = [
      'preset-name-label',
      'preset-name-input',
      'preset-id',
      'preset-save'
    ].map((id) => findNode(PRESETS_PAGE, id))
    expect([
      label?.props,
      [input?.aria, input?.props, input?.bind, input?.on],
      [badge?.props, badge?.bind],
      [save?.props, save?.on]
    ]).toEqual([
      { variant: 'inherit', text: { $t: 'studio:presetNameLabel' } },
      [
        { label: { $t: 'studio:presetNameLabel' } },
        { placeholder: { $t: 'studio:presetNameHint' } },
        { value: view('nameValue') },
        {
          change: {
            steps: [
              {
                set: { store: 'presets', select: 'nameDraft' },
                value: { edited: true, text: { $event: true } }
              }
            ]
          }
        }
      ],
      [{ variant: 'outline' }, { text: view('presetId') }],
      [
        { variant: 'outline', testId: 'btn-preset-save', label: { $t: 'studio:presetSaveBtn' } },
        {
          press: {
            steps: [
              { effect: 'save-preset', args: { preset: view('namedDraft'), save: true } },
              { set: { store: 'presets', select: 'nameDraft' }, value: NO_NAME }
            ]
          }
        }
      ]
    ])
  })

  it('wire each block card to its row, its typed text and its apply button', () => {
    /** Card list, card, its texts, input, error and apply button. */
    const [list, card, title, file, version, summary, input, error, apply] = [
      'preset-blocks',
      'preset-block',
      'preset-block-title',
      'preset-block-file',
      'preset-block-version',
      'preset-block-summary',
      'preset-block-input',
      'preset-block-error',
      'preset-block-apply'
    ].map((id) => findNode(PRESETS_PAGE, id))
    expect([
      list?.template,
      card?.data,
      [title?.bind, file?.props, file?.bind, version?.props, version?.bind],
      summary?.props,
      [input?.aria, input?.props, input?.bind, input?.on],
      [error?.when, error?.aria, error?.props],
      [apply?.props, apply?.bind, apply?.on]
    ]).toEqual([
      { rows: view('blockRows'), itemKey: 'key' },
      { testid: { $item: 'cardTestId' } },
      [
        { text: { $item: 'title' } },
        { variant: 'outline' },
        { text: { $item: 'outputFile' } },
        { variant: 'secondary' },
        { text: { $item: 'version' } }
      ],
      { variant: 'inherit', text: { $item: 'summary' } },
      [
        { invalid: { $item: 'hasError' }, label: { $item: 'title' } },
        { rows: 4 },
        { value: { $item: 'text' }, testId: { $item: 'inputTestId' } },
        {
          change: {
            steps: [
              {
                effect: 'preset-block-draft',
                args: { key: { $item: 'key' }, text: { $event: true } }
              }
            ]
          }
        }
      ],
      [{ $item: 'hasError' }, { role: 'alert' }, { variant: 'inherit', text: { $item: 'error' } }],
      [
        { variant: 'outline' },
        { label: { $item: 'applyLabel' } },
        { press: { steps: [{ effect: 'apply-preset-block', args: { key: { $item: 'key' } } }] } }
      ]
    ])
  })
})

describe('preset form text', () => {
  it('names the form and every block title and summary in both languages', () => {
    /** Message keys the form reads. */
    const keys = [
      'presetNameLabel',
      'presetNameHint',
      'presetSaveBtn',
      'presetBlockMustBeObject',
      'presetApplyPrefix',
      ...PRESET_BLOCK_KEYS.map((key) => `presetSummary${key[0]?.toUpperCase()}${key.slice(1)}`),
      ...PRESET_BLOCK_KEYS.map((key) => `presetTitle${key[0]?.toUpperCase()}${key.slice(1)}`)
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
