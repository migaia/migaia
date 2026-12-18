/**
 * Presets have one home: the presets page. Its form opens in a right drawer, creates and edits, and
 * lists the plugins a project can start with by name and purpose, so nobody types plugin ids. Every
 * preset entry of the materials page leads there, and the material form repeats no field and names
 * its fields in the reader's language.
 */
import { describe, expect, it } from 'vitest'
import { computeGovernanceView } from '../metadata/derives/governance-view.ts'
import { computePresetFormView } from '../metadata/derives/preset-form-view.ts'
import { computePresetsAuditView } from '../metadata/derives/presets-audit-view.ts'
import { computeWorkspaceWizardView } from '../metadata/derives/workspace-wizard-view.ts'
import { runOpenGovernanceKind } from '../metadata/effects/open-governance-kind.ts'
import { runPresetOpenForm } from '../metadata/effects/preset-open-form.ts'
import { runPresetTogglePlugin } from '../metadata/effects/preset-toggle-plugin.ts'
import { runSavePreset } from '../metadata/effects/save-preset.ts'
import { buildGovStructuredModel } from '../metadata/helpers/gov-structured.ts'
import { matrixTargets } from '../metadata/helpers/matrix-targets.ts'
import { kindPagePath } from '../metadata/helpers/scope-paths.ts'
import { readComposed } from './composed-metadata.ts'

/** In-memory store with the `get`/`setField` surface effects use. */
class FakeStore {
  /** Current fields. */
  #state: Record<string, unknown>

  /** Starts with `state`. */
  constructor(state: Record<string, unknown>) {
    this.#state = { ...state }
  }

  /** Current fields. */
  get(): Record<string, unknown> {
    return this.#state
  }

  /** Replaces one field. */
  setField(key: string, value: unknown): void {
    this.#state = { ...this.#state, [key]: value }
  }
}

/** Catalog that records commands. */
class RecordingCatalog {
  /** Commands posted, in order. */
  readonly calls: { path: string; payload: Readonly<Record<string, unknown>> }[] = []

  /** Records one command. */
  async mutate(call: {
    readonly path: string
    readonly payload: Readonly<Record<string, unknown>>
  }): Promise<unknown> {
    this.calls.push(call)
    return { ok: true }
  }
}

/** One offered plugin. */
function plugin(id: string, zh: string) {
  return { id, title: { zh, en: id }, description: { zh: `${zh}的用途`, en: `What ${id} does` } }
}

/** Plugin groups as the service lists them. */
const GROUPS = [
  {
    id: 'state',
    single: true,
    plugins: [plugin('store-zustand', '甲'), plugin('store-jotai', '乙')]
  },
  { id: 'visual', single: false, plugins: [plugin('motion', '动效'), plugin('graphics', '三维')] }
]

/** Presets seen from workspace `shop`: the organization's and its own. */
const PRESETS = [
  {
    id: 'org-brand',
    name: 'Org',
    version: 3,
    scope: { level: 'tenant', tenant: 'acme' },
    defaultPlugins: []
  },
  {
    id: 'shop-brand',
    name: 'Shop',
    version: 2,
    scope: { level: 'workspace', tenant: 'acme', workspace: 'shop' },
    defaultPlugins: ['store-jotai', 'motion', 'gone-plugin']
  }
]

/** Effect context on workspace `shop` of `acme`. */
function contextOf(detail: unknown = undefined, forms: Record<string, unknown> = {}) {
  return {
    detail,
    stores: {
      session: new FakeStore({ locale: 'zh', activeTenant: 'acme', activeWorkspace: 'shop' }),
      ui: new FakeStore({}),
      forms: new FakeStore({ presetPlugins: [], presetEditing: '', ...forms }),
      catalog: new FakeStore({ presets: PRESETS, presetPluginGroups: GROUPS })
    },
    resources: { catalog: new RecordingCatalog() }
  }
}

/** Node of a composed metadata tree. */
type INode = { readonly id?: string; readonly part?: string; readonly children?: readonly INode[] }

/** Root of fragment `name`. */
function rootOf(name: string): INode {
  return JSON.parse(readComposed(new URL(`../metadata/fragments/${name}.json`, import.meta.url)))
    .root as INode
}

/** Every node below `node`, itself first. */
function nodesOf(node: INode): readonly INode[] {
  return [node, ...(node.children ?? []).flatMap(nodesOf)]
}

describe('preset form', () => {
  it('lists plugins by name and purpose, grouped, with the chosen ones checked', () => {
    const view = computePresetFormView({
      session: { locale: 'zh' },
      forms: { presetEditing: '', presetPlugins: ['motion'] },
      catalog: { presetPluginGroups: GROUPS }
    })
    expect(view.groups.map((group) => group.single)).toEqual([true, false])
    expect(view.groups[0]?.title).toMatch(/[一-龥]/)
    expect(view.groups[1]?.plugins).toEqual([
      { id: 'motion', title: '动效', description: '动效的用途', checked: true },
      { id: 'graphics', title: '三维', description: '三维的用途', checked: false }
    ])
  })

  it('keeps one plugin per job and any number elsewhere', async () => {
    const ctx = contextOf()
    for (const [value, checked] of [
      ['store-zustand', true],
      ['motion', true],
      ['store-jotai', true],
      ['graphics', true],
      ['motion', false]
    ] as const)
      await runPresetTogglePlugin({ ...ctx, detail: { value, checked } } as never)
    expect(ctx.stores.forms.get().presetPlugins).toEqual(['store-jotai', 'graphics'])
  })

  it('creates with the chosen plugins and sends no field the page does not show', async () => {
    const ctx = contextOf(undefined, {
      presetName: '门店',
      presetId: 'store-front',
      presetPlugins: ['motion']
    })
    await runSavePreset(ctx as never)
    expect(ctx.resources.catalog.calls[0]?.path).toMatch(/preset\.create$/)
    expect(ctx.resources.catalog.calls[0]?.payload).toEqual({
      id: 'store-front',
      name: '门店',
      defaultPlugins: ['motion']
    })
  })

  it('opens a saved preset for editing and saves it as an update', async () => {
    const ctx = contextOf({ value: 'shop-brand' })
    await runPresetOpenForm(ctx as never)
    expect(ctx.stores.ui.get().createPresetOpen).toBe(true)
    // A plugin the platform no longer offers is dropped, since the service would refuse it.
    expect(ctx.stores.forms.get()).toMatchObject({
      presetEditing: 'shop-brand',
      presetId: 'shop-brand',
      presetName: 'Shop',
      presetPlugins: ['store-jotai', 'motion']
    })
    await runSavePreset(ctx as never)
    expect(ctx.resources.catalog.calls[0]?.path).toMatch(/preset\.update$/)
  })

  it('opens empty for a new preset after one was edited', async () => {
    const ctx = contextOf(undefined, { presetEditing: 'x', presetId: 'x', presetName: 'X' })
    await runPresetOpenForm(ctx as never)
    expect(ctx.stores.forms.get()).toMatchObject({
      presetEditing: '',
      presetId: '',
      presetName: '',
      presetPlugins: []
    })
  })

  it('is a right drawer', () => {
    const parts = nodesOf(rootOf('presets-body')).map((node) => node.part)
    expect(parts).toContain('shadcn:sheet-content')
    expect(parts).not.toContain('shadcn:dialog-content')
  })
})

describe('preset cards of a new project', () => {
  it('say which plugins the project will get', () => {
    const view = computeWorkspaceWizardView({
      session: { locale: 'zh' },
      ui: {},
      catalog: { presets: PRESETS, presetPluginGroups: GROUPS }
    })
    const cards = new Map(view.presetCards.map((card) => [card.id, card.description]))
    expect(cards.get('shop-brand')).toBe('乙、动效、gone-plugin')
    expect(cards.get('org-brand')).toBe('基础插件')
  })
})

describe('preset rows', () => {
  it('show version and plugins, and only presets of the open scope can be edited', () => {
    const view = computePresetsAuditView({
      session: { locale: 'zh', activeTenant: 'acme', activeWorkspace: 'shop' },
      ui: {},
      catalog: {
        me: { tenants: [{ id: 'acme', role: 'owner' }] },
        presets: PRESETS,
        presetPluginGroups: GROUPS
      }
    })
    const rows = view.presetRows.map((row) => [row.version, row.plugins, row.canEdit])
    expect(rows).toEqual([
      ['3', '—', false],
      ['2', '乙、动效、gone-plugin', true]
    ])
  })
})

describe('presets seen from the materials page', () => {
  it('open the presets page of the scope', () => {
    expect(kindPagePath('acme', 'shop', 'preset')).toBe('/t/acme/w/shop/presets')
    expect(kindPagePath('acme', '', 'preset')).toBe('/t/acme/presets')
    expect(kindPagePath('acme', 'shop', 'theme')).toBe('/t/acme/w/shop/governance')
  })

  it('leave the filter of the materials page as it was', async () => {
    const ctx = contextOf({ value: 'preset', role: 'theme-preset' })
    await runOpenGovernanceKind(ctx as never)
    expect(ctx.stores.ui.get().assetKindFilter).toBeUndefined()
  })

  it('are not listed or offered as a material kind', () => {
    const view = computeGovernanceView({
      session: { locale: 'zh', activeTenant: 'acme' },
      ui: { assetDomain: 'theme-preset' },
      catalog: {
        presets: PRESETS,
        governance: [{ id: 'old', kind: 'preset', scope: 'org', name: 'Old', version: '1.0.0' }]
      }
    })
    expect(view.resolvedAssets).toEqual([])
    expect(view.kindOptions.map((option) => option.id)).not.toContain('preset')
  })

  it('lead from the overview matrix to the presets pages', () => {
    const targets = matrixTargets(
      { tenant: 'acme', workspaces: [{ id: 'shop', title: 'Shop' }], projects: [] },
      'preset'
    )
    expect(targets.orgHref).toBe('/t/acme/presets')
    expect(targets.workspaceTargets[0]?.href).toBe('/t/acme/w/shop/presets')
  })
})

describe('material form', () => {
  it('is a right drawer', () => {
    const parts = nodesOf(rootOf('governance-editor-dialog')).map((node) => node.part)
    expect(parts).toContain('shadcn:sheet-content')
    expect(parts).not.toContain('shadcn:dialog-content')
  })

  it('does not repeat the id and names fields in the reader language', () => {
    const rows = buildGovStructuredModel(
      { id: 'release', allowedIntegrations: [], requiredChecks: [], requireShipApproval: false },
      'policy',
      undefined,
      'zh'
    ).contractRows
    expect(rows.map((row) => row.field)).not.toContain('id')
    for (const row of rows) expect(row.label, row.field).toMatch(/[一-龥]/)
  })
})
