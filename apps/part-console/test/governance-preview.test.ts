/**
 * Material Center preview dialog and project wizard step 3, as a reader sees them:
 *
 * - The preview names the asset's own kind, scope and version (the same words as its list row), never
 *   the page's scope or an invented version;
 * - An asset without stored source shows its metadata only, not a generated `define*` template that
 *   reads like real source;
 * - The source block keeps its line breaks in a monospace block;
 * - The theme strategy control on wizard step 3 has a visible label.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { runGovOpenPreview } from '../metadata/effects/gov-open-preview.ts'

/** Directory of the console's page metadata. */
const PAGES = join(import.meta.dirname, '..', 'metadata', 'pages')

/** One page node of the metadata JSON, as far as these checks read it. */
type INode = {
  readonly id?: string
  readonly part?: string
  readonly className?: string
  readonly props?: Readonly<Record<string, unknown>>
  readonly children?: readonly INode[]
}

/** Depth-first search for the node with `id` below `node`. */
function findNode(node: INode, id: string): INode | undefined {
  if (node.id === id) return node
  for (const child of node.children ?? []) {
    /** Match inside this child. */
    const hit = findNode(child, id)
    if (hit !== undefined) return hit
  }
  return undefined
}

/** Root node of one fragment file. */
function readFragment(name: string): INode {
  return (
    JSON.parse(readFileSync(join(PAGES, '..', 'fragments', `${name}.json`), 'utf8')) as {
      readonly root: INode
    }
  ).root
}

/** Root node of one page file. */
function readPage(name: string): INode {
  return (JSON.parse(readFileSync(join(PAGES, `${name}.json`), 'utf8')) as { readonly root: INode })
    .root
}

/** In-memory store with the `get`/`setField` surface the effect uses. */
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

describe('material center preview', () => {
  it('shows the row kind, scope and version, and no generated source for an asset without source', async () => {
    /** Page store: the page itself is a workspace page. */
    const ui = new FakeStore({ assetScope: 'workspace' })
    /** Catalog with one preset that carries no source. */
    const catalog = new FakeStore({
      governance: [{ id: 'ecommerce-admin', kind: 'preset' }]
    })
    await runGovOpenPreview({
      detail: {
        value: 'preset:ecommerce-admin',
        name: 'E-Commerce Admin',
        meta: '预设 · 组织 · —',
        scope: 'org',
        version: '—'
      },
      stores: { ui, catalog }
    })
    /** Fields the dialog binds. */
    const state = ui.get()
    expect(state.govPreviewOpen).toBe(true)
    expect(state.govActiveAssetMeta).toBe('预设 · 组织 · —')
    /** Text of the source block. */
    const spec = String(state.govActiveAssetSpec)
    expect(spec).not.toContain('defineHelper')
    expect(spec).not.toContain('workspace')
    expect(JSON.parse(spec)).toEqual({ id: 'ecommerce-admin', kind: 'preset', scope: 'org' })
  })

  it('shows stored source before the metadata', async () => {
    /** Page store. */
    const ui = new FakeStore({})
    /** Catalog with one theme that carries its source. */
    const catalog = new FakeStore({
      governance: [{ id: 'tianshu', kind: 'theme', source: 'export default 1\n' }]
    })
    await runGovOpenPreview({
      detail: {
        value: 'theme:tianshu',
        name: 'tianshu',
        meta: 'm',
        scope: 'org',
        version: '0.1.0'
      },
      stores: { ui, catalog }
    })
    /** Text of the source block. */
    const spec = String(ui.get().govActiveAssetSpec)
    expect(spec.startsWith('export default 1\n\n')).toBe(true)
    expect(spec).toContain('"version": "0.1.0"')
  })

  it('renders the source block as preformatted monospace text', () => {
    /** Source block node. */
    const spec = findNode(readFragment('governance-body'), 'gov-preview-spec')
    expect(spec?.className).toContain('whitespace-pre-wrap')
    expect(spec?.className).toContain('font-mono')
  })

  it('renders the ship dialog diff as preformatted monospace text', () => {
    /** Diff block node of the ship dialog. */
    const diff = findNode(readFragment('governance-body'), 'gov-ship-diff-preview')
    expect(diff?.className).toContain('whitespace-pre-wrap')
    expect(diff?.className).toContain('font-mono')
  })
})

describe('project wizard step 4', () => {
  it('labels the theme strategy control with visible text', () => {
    /** Step 4 pane. */
    const pane = findNode(readPage('create-project'), 'wizard-step-4-pane')
    /** Label and select of the theme strategy. */
    const group = pane ? findNode(pane, 'create-proj-theme-mode-group') : undefined
    /** Ids of the group's children, in order. */
    const ids = (group?.children ?? []).map((child) => child.id)
    /** Label node, inside the heading that sits right above the select. */
    const label = pane ? findNode(pane, 'create-proj-theme-mode-label') : undefined
    expect(label?.props?.text).toEqual({ $t: 'console:project.themeModeLabel' })
    expect(ids.indexOf('create-proj-theme-mode-heading')).toBe(
      ids.indexOf('create-proj-theme-mode') - 1
    )
  })
})
