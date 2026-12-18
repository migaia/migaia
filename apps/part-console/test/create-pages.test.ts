/**
 * Creating a workspace and creating a project are pages of their own, not modals: each has an
 * address, a vertical step list beside the form, and starts clean whenever it is entered.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { runConsoleRouteSync } from '../metadata/helpers/client-sync-route.ts'
import { INITIAL_ALIAS_ROWS } from '../metadata/helpers/wizard-config.ts'
import { buildShellCrumbs } from '../metadata/helpers/shell-crumbs.ts'
import { tConsole } from '../metadata/messages/console.ts'
import { readComposed } from './composed-metadata.ts'

/** Metadata folder of the console. */
const METADATA = new URL('../metadata/', import.meta.url)

/** Text of a metadata file. */
function text(path: string): string {
  const file = new URL(path, METADATA)
  return path.endsWith('.json') ? readComposed(file) : readFileSync(file, 'utf8')
}

/** Metadata node read by this test. */
type INode = {
  readonly id: string
  readonly when?: unknown
  readonly children?: readonly INode[]
}

/** Node `id` at or under `node`. */
function findNode(node: INode, id: string): INode | undefined {
  if (node.id === id) return node
  for (const child of node.children ?? []) {
    const found = findNode(child, id)
    if (found !== undefined) return found
  }
  return undefined
}

/** Node `id` of a metadata file. */
function nodeOf(file: string, id: string): INode | undefined {
  return findNode((JSON.parse(text(file)) as { readonly root: INode }).root, id)
}

/** Ids of the direct children of node `id`. */
function childIds(file: string, id: string): readonly string[] {
  return (nodeOf(file, id)?.children ?? []).map((child) => child.id)
}

/** The two creation pages: file, address and the stepper's test id. */
const PAGES = [
  { file: 'pages/create-workspace.json', route: '/t/:tenant/new', flow: 'ws-flow' },
  { file: 'pages/create-project.json', route: '/t/:tenant/w/:workspace/new', flow: 'wizard-flow' }
] as const

/** Store handle over a plain record. */
function store(state: Record<string, unknown>) {
  return {
    get: () => state,
    setField: (key: string, value: unknown) => {
      state[key] = value
    },
    subscribe: () => () => undefined
  }
}

/** Runs the route sync with the browser at `path`, coming from `from`. */
function enter(ui: Record<string, unknown>, from: string, path: string): void {
  /** Location of the test runtime, put back afterwards. */
  const before = Object.getOwnPropertyDescriptor(globalThis, 'location')
  Object.defineProperty(globalThis, 'location', {
    configurable: true,
    value: { pathname: path, search: '' }
  })
  try {
    runConsoleRouteSync(
      { session: store({}), ui: store(ui), catalog: store({ currentPath: from }) },
      {},
      {
        orgSummary: () => Promise.resolve(null),
        platformIntegrations: () => Promise.resolve(undefined),
        workspaceMissing: () => Promise.resolve(false)
      } as never
    )
  } finally {
    if (before === undefined) Reflect.deleteProperty(globalThis, 'location')
    else Object.defineProperty(globalThis, 'location', before)
  }
}

describe('creation pages', () => {
  it.each(PAGES)('$file is a routed page with a vertical stepper and no modal', (page) => {
    /** Page document. */
    const body = text(page.file)
    /** Parsed page. */
    const doc = JSON.parse(body) as { readonly route: string; readonly parent: string }
    expect(doc.route).toBe(page.route)
    expect(doc.parent).toBe('console-layout')
    expect(body).toContain(`"testId": "${page.flow}"`)
    expect(body).toContain('"orientation": "vertical"')
    expect(body).not.toContain('"part": "shadcn:dialog"')
  })

  it('leaves no creation modal or its open flag behind', () => {
    /** Documents that could still host the modals. */
    const files = ['pages', 'fragments'].flatMap((dir) =>
      readdirSync(new URL(`${dir}/`, METADATA)).map((name) => `${dir}/${name}`)
    )
    for (const file of [...files, 'stores/ui.ts', 'effects/open-dialog.ts'])
      expect(text(file), file).not.toMatch(/createWsOpen|createProjOpen/)
  })

  it('starts clean when entered, however it is reached', () => {
    /** UI state left by an abandoned wizard. */
    const ui: Record<string, unknown> = {
      createWsStep: 3,
      createProjStep: 4,
      wizardAdvancedOpen: true,
      advancedSlugOpen: true,
      slugTouched: true,
      wizardAliases: [],
      wizardRegistries: [{ id: 'r' }],
      wizardGitConfig: [{ id: 'g' }],
      dialogScopeError: 'x'
    }
    enter(ui, '/t/acme', '/t/acme/new')
    expect(ui).toMatchObject({
      createWsStep: 1,
      createProjStep: 1,
      wizardAdvancedOpen: false,
      advancedSlugOpen: false,
      slugTouched: false,
      wizardAliases: INITIAL_ALIAS_ROWS,
      wizardRegistries: [],
      wizardGitConfig: [],
      dialogScopeError: ''
    })
    ui.createProjStep = 3
    enter(ui, '/t/acme/w/shop', '/t/acme/w/shop/new')
    expect(ui.createProjStep).toBe(1)
  })

  it('keeps the progress while the page stays open', () => {
    /** UI state of a wizard on its third step. */
    const ui: Record<string, unknown> = { createProjStep: 3 }
    enter(ui, '/t/acme/w/shop/new', '/t/acme/w/shop/new')
    expect(ui.createProjStep).toBe(3)
  })

  it('names the creation page in the breadcrumb', () => {
    /** Last crumb of `path` in workspace `workspace`. */
    const last = (workspace: string, path: string) =>
      buildShellCrumbs('acme', 'Acme', '/t/acme', workspace, '', path, 'Shop', '', 'en').at(-1)
    expect(last('', '/t/acme/new')).toMatchObject({
      label: tConsole('en', 'workspace.createBtn'),
      current: true
    })
    expect(last('shop', '/t/acme/w/shop/new')).toMatchObject({
      label: tConsole('en', 'project.title'),
      current: true
    })
  })
})

describe('form spacing', () => {
  it('lets the form grid space the fields, so no field adds a margin of its own', () => {
    expect(text('parts/console-auth-field.tsx')).not.toMatch(/\bmb-\d/)
  })

  it('warns that Monorepo cannot be changed once the workspace exists', () => {
    /** Workspace creation page. */
    const body = text('pages/create-workspace.json')
    expect(body).toContain('"testid": "create-ws-monorepo-warning"')
    expect(body).toContain('console:workspace.monorepoLocked')
  })

  it('shows an empty list only as its add button, with no blank gap above it', () => {
    /** Row lists of the toolchain and repository steps, by file. */
    const lists = [
      ['fragments/toolchain-fields.json', 'create-proj-alias-rows', 'hasAliasRows'],
      ['fragments/repo-settings-fields.json', 'create-proj-registry-rows', 'hasRegistryRows'],
      ['fragments/repo-settings-fields.json', 'create-proj-git-rows', 'hasGitRows']
    ] as const
    for (const [file, id, flag] of lists)
      expect(nodeOf(file, id)?.when, id).toEqual({ derive: 'wizard-config-view', select: flag })
  })

  it('keeps the wizard actions a direct part of the form, so they stick while a long step scrolls', () => {
    expect(childIds('pages/create-workspace.json', 'ws-root-form')).toContain('ws-root-footer')
    expect(childIds('pages/create-project.json', 'create-proj-form')).toContain(
      'create-proj-footer'
    )
  })

  it('gives every wizard label the one shared label style', () => {
    for (const file of [
      'fragments/toolchain-fields.json',
      'fragments/repo-settings-fields.json',
      'pages/create-project.json'
    ])
      expect(text(file), file).not.toContain('text-xs font-semibold')
  })
})
