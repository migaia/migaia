import { existsSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createUnit, newPageDocument, removeUnit, renameAddress } from '../src/edit-units.ts'
import { HostErrorCode } from '../src/error-code.ts'
import { cleanupFlowProjects, flowProject } from './helpers/flow-fixture.ts'

afterEach(cleanupFlowProjects)

/** Coded error thrown by `promise`, or `undefined` when it resolves. */
async function rejectionCode(promise: Promise<unknown>): Promise<string | undefined> {
  try {
    await promise
  } catch (error) {
    return (error as { readonly code?: string }).code
  }
  return undefined
}

/** Coded error thrown by `fn`, or `undefined` when it returns. */
function thrownCode(fn: () => unknown): string | undefined {
  try {
    fn()
  } catch (error) {
    return (error as { readonly code?: string }).code
  }
  return undefined
}

/** Store module source with `initial` state `{ a: 1 }`. */
const STORE = `import { defineStore } from '@migaia/part-host'\nexport default defineStore({ initial: 'initial' })\nexport const initial = { a: 1 }\n`

/** Project files where store `prefs` and resource `api` are referenced in every supported place. */
const REFERENCES: Readonly<Record<string, string>> = {
  'stores/prefs.ts': STORE,
  'stores/other.ts': STORE,
  'resources/api.ts': `import { defineResource } from '@migaia/part-host'\nexport default defineResource({ operations: { list: 'list' }, reads: ['list'] })\nexport async function list() { return [] }\n`,
  'effects/sync.ts': `import { defineEffect } from '@migaia/part-host'\nexport default defineEffect({ run: 'run', reads: ['prefs.a', 'other'], writes: ['prefs'], resources: ['api'] })\nexport async function run(ctx: any) { ctx.stores.prefs.get(); ctx.stores['prefs'].get(); ctx.stores["prefs"].get() }\n`,
  'derives/flag.ts': `import { defineDerive } from '@migaia/part-host'\nexport default defineDerive({ reads: ['other.a'], compute: 'flag' })\nexport function flag(deps: any) { return deps.prefs }\n`,
  'contexts/ctx.ts': `import { defineContext } from '@migaia/part-host'\nexport default defineContext({ fields: { a: { store: 'prefs', select: 'a' }, b: { store: 'other', select: 'a' } } })\n`,
  'pages/home.json': JSON.stringify({
    id: 'home',
    route: '/',
    root: {
      id: 'home-root',
      part: 'box',
      sectionStore: 'prefs',
      stores: ['prefs', 'other'],
      bind: { title: { store: 'prefs', select: 'a' }, rows: { resource: 'api.list' } },
      children: [
        { id: 'c1', part: 'box', stores: 'prefs', bind: { x: { resource: 'other-api' } } },
        { id: 'c2', part: 'box', stores: 'other' }
      ]
    }
  })
}

describe('createUnit', () => {
  it('writes stubs for derives, themes and plain kinds, and pages with the starter config', () => {
    /** Project root. */
    const root = flowProject({})
    /** Created derive. */
    const derive = createUnit(root, { kind: 'derive', id: 'total', config: { reads: 'bad' } })
    expect(derive.address).toBe('derive:total')
    /** Derive source. */
    const deriveSource = readFileSync(derive.file, 'utf8')
    expect(deriveSource).toContain('export function compute(deps: IProjectDeriveDeps<"total">)')
    expect(deriveSource).toContain('"reads": []')
    /** Derive with a named compute. */
    const named = createUnit(root, { kind: 'derive', id: 'sum', config: { compute: 'sum' } })
    expect(readFileSync(named.file, 'utf8')).toContain('export function sum(')
    /** Theme with defaults. */
    const theme = createUnit(root, { kind: 'theme', id: 'brand', config: { system: false } })
    expect(readFileSync(theme.file, 'utf8')).toContain('"system": false')
    expect(readFileSync(theme.file, 'utf8')).toContain('"default": "dark"')
    /** Plain model stub. */
    const model = createUnit(root, { kind: 'model', id: 'user', config: { kind: 'x', fields: {} } })
    expect(readFileSync(model.file, 'utf8')).toBe(
      `import { defineModel } from '@migaia/part-host'\n\nexport default defineModel({\n  "fields": {}\n})\n`
    )
    /** Store stub with a reducer. */
    const store = createUnit(root, { kind: 'store', id: 'cart', config: { reducer: 'reduce' } })
    expect(readFileSync(store.file, 'utf8')).toContain(
      'export function reduce(state: typeof initial'
    )
    expect(createUnit(root, { kind: 'part', id: 'card' }).file.endsWith('.tsx')).toBe(true)
  })

  it('creates pages and refuses bad kinds, ids and existing files', () => {
    /** Project root whose config is removed so the page brings the starter config. */
    const root = flowProject({})
    /** Config path. */
    const config = join(root, 'part.config.ts')
    rmSync(config)
    expect(createUnit(root, { kind: 'page', id: 'about' }).files).toEqual([
      join(root, 'pages/about.json'),
      config
    ])
    expect(existsSync(config)).toBe(true)
    expect(createUnit(root, { kind: 'page', id: 'team' }).files).toHaveLength(1)
    expect(thrownCode(() => createUnit(root, { kind: 'page', id: 'about' }))).toBe(
      HostErrorCode.UNIT_EXISTS
    )
    expect(thrownCode(() => createUnit(root, { kind: 'page', id: 'Bad Id' }))).toBe(
      HostErrorCode.INVALID_UNIT_ID
    )
    expect(thrownCode(() => createUnit(root, { kind: 'widget', id: 'x' }))).toBe(
      HostErrorCode.EDIT_INVALID_COMMAND
    )
    expect(thrownCode(() => createUnit(root, { kind: 'store', id: 'Bad Id' }))).toBe(
      HostErrorCode.INVALID_UNIT_ID
    )
    createUnit(root, { kind: 'store', id: 'dup' })
    expect(thrownCode(() => createUnit(root, { kind: 'store', id: 'dup' }))).toBe(
      HostErrorCode.UNIT_EXISTS
    )
    expect(newPageDocument('help', { title: ' Help ', route: ' ' })).toMatchObject({
      id: 'help',
      route: '/help',
      title: 'Help'
    })
  })
})

describe('removeUnit for pages', () => {
  it('removes a page unless it is missing or the last one', async () => {
    /** Project with two pages. */
    const root = flowProject({
      'pages/about.json': JSON.stringify({
        id: 'about',
        route: '/about',
        root: { id: 'r', part: 'box' }
      })
    })
    expect(await rejectionCode(removeUnit(root, 'page:nowhere'))).toBe(
      HostErrorCode.EDIT_TARGET_NOT_FOUND
    )
    /** Removal result. */
    const removed = await removeUnit(root, 'page:about')
    expect(removed.address).toBe('page:about')
    expect(existsSync(join(root, 'pages/about.json'))).toBe(false)
    expect(await rejectionCode(removeUnit(root, 'page:home'))).toBe(
      HostErrorCode.EDIT_INVALID_COMMAND
    )
  })
})

describe('renameAddress', () => {
  it('rewrites store references in pages, unit configs and effect or derive sources', async () => {
    /** Project referencing store `prefs` everywhere. */
    const root = flowProject(REFERENCES)
    /** Rename result. */
    const result = await renameAddress(root, 'store:prefs', 'store:settings')
    expect(result.to).toBe('store:settings')
    expect(result.updatedFiles).toEqual(
      expect.arrayContaining([
        'stores/settings.ts',
        'pages/home.json',
        'effects/sync.ts',
        'derives/flag.ts',
        'contexts/ctx.ts'
      ])
    )
    /** Rewritten page document. */
    const home = JSON.parse(readFileSync(join(root, 'pages/home.json'), 'utf8'))
    expect(home.root.sectionStore).toBe('settings')
    expect(home.root.stores).toEqual(['settings', 'other'])
    expect(home.root.bind.title.store).toBe('settings')
    expect(home.root.children[0].stores).toBe('settings')
    expect(home.root.children[1].stores).toBe('other')
    /** Rewritten effect source. */
    const effect = readFileSync(join(root, 'effects/sync.ts'), 'utf8')
    expect(effect).toContain(`'settings.a'`)
    expect(effect).toContain(
      `ctx.stores.settings.get(); ctx.stores['settings'].get(); ctx.stores["settings"].get()`
    )
    expect(readFileSync(join(root, 'derives/flag.ts'), 'utf8')).toContain('deps.settings')
    expect(readFileSync(join(root, 'contexts/ctx.ts'), 'utf8')).toContain(`'settings'`)
  })

  it('rewrites resource references and refuses invalid renames', async () => {
    /** Project referencing resource `api`. */
    const root = flowProject(REFERENCES)
    /** Rename result. */
    const result = await renameAddress(root, 'resource:api', 'resource:backend')
    expect(result.updatedFiles).toEqual(
      expect.arrayContaining(['resources/backend.ts', 'pages/home.json', 'effects/sync.ts'])
    )
    /** Rewritten page document. */
    const home = JSON.parse(readFileSync(join(root, 'pages/home.json'), 'utf8'))
    expect(home.root.bind.rows.resource).toBe('backend.list')
    expect(home.root.children[0].bind.x.resource).toBe('other-api')
    expect(readFileSync(join(root, 'effects/sync.ts'), 'utf8')).toContain(`'backend'`)

    expect(await rejectionCode(renameAddress(root, 'store:prefs', 'resource:prefs'))).toBe(
      HostErrorCode.EDIT_INVALID_COMMAND
    )
    expect(await rejectionCode(renameAddress(root, 'store:prefs', 'store:Bad Id'))).toBe(
      HostErrorCode.INVALID_UNIT_ID
    )
    expect(await rejectionCode(renameAddress(root, 'store:ghost', 'store:spirit'))).toBe(
      HostErrorCode.EDIT_TARGET_NOT_FOUND
    )
    expect(await rejectionCode(renameAddress(root, 'store:prefs', 'store:other'))).toBe(
      HostErrorCode.UNIT_EXISTS
    )
  })

  it('rewrites effect, derive, context, model and part references in pages', async () => {
    /** Project whose page references each other unit kind. */
    const root = flowProject({
      'stores/prefs.ts': STORE,
      'effects/boot.ts': `import { defineEffect } from '@migaia/part-host'\nexport default defineEffect({ run: 'run', reads: [], writes: [] })\nexport async function run() {}\n`,
      'derives/flag.ts': `import { defineDerive } from '@migaia/part-host'\nexport default defineDerive({ reads: [], compute: 'flag' })\nexport function flag() { return true }\n`,
      'contexts/ctx.ts': `import { defineContext } from '@migaia/part-host'\nexport default defineContext({ fields: { a: { store: 'prefs', select: 'a' } } })\n`,
      'models/user.ts': `import { defineModel } from '@migaia/part-host'\nexport default defineModel({ fields: { name: { type: 'string' } } })\n`,
      'pages/home.json': JSON.stringify({
        id: 'home',
        route: '/',
        onMount: 'boot',
        root: {
          id: 'home-root',
          part: 'box',
          context: 'ctx',
          form: { model: 'user' },
          bind: { on: { derive: 'flag' } },
          on: { click: [{ effect: 'boot' }] }
        }
      })
    })
    await renameAddress(root, 'effect:boot', 'effect:start')
    await renameAddress(root, 'derive:flag', 'derive:enabled')
    await renameAddress(root, 'context:ctx', 'context:scope')
    await renameAddress(root, 'model:user', 'model:person')
    await renameAddress(root, 'part:box', 'part:frame')
    /** Rewritten page document. */
    const home = JSON.parse(readFileSync(join(root, 'pages/home.json'), 'utf8'))
    expect(home.onMount).toBe('start')
    expect(home.root).toMatchObject({
      part: 'frame',
      context: 'scope',
      form: { model: 'person' },
      bind: { on: { derive: 'enabled' } },
      on: { click: [{ effect: 'start' }] }
    })
    expect(existsSync(join(root, 'parts/frame/index.tsx'))).toBe(true)
  })
})
