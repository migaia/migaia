/**
 * Acceptance tests for versioned project presets: creation with shadcn/Tailwind/component options,
 * project creation stamping generated config/theme/components and preset id/version, non-mutating
 * preset upgrades, diff preview prior to confirmation, and history recording on apply.
 */
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { PresetService, type IPresetFileDiff, type IPresetRecord } from '../src/presets/index.ts'
import { prefixOf, readProject, writeProject, type IProjectRef } from '../src/project-core.ts'
import { ProjectTreeStore } from '../src/project-tree/index.ts'
import { CatalogStore } from '../src/store.ts'

/** Cleanup callbacks executed after each test. */
const cleanups: (() => Promise<void> | void)[] = []

afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup()
})

/** Opens a fresh SQLite `CatalogStore` and seeds one empty project. */
async function openPresetFixture(): Promise<{
  readonly store: CatalogStore
  readonly presets: PresetService
  readonly tree: ProjectTreeStore
  readonly ref: IProjectRef
}> {
  /** Temporary SQLite directory. */
  const dir = mkdtempSync(join(tmpdir(), 'part-catalog-preset-test-'))
  /** Opened catalog store. */
  const store = await CatalogStore.open(join(dir, 'catalog.db'))
  cleanups.push(async () => {
    await store.close()
    rmSync(dir, { recursive: true, force: true })
  })
  /** Target project reference. */
  const ref: IProjectRef = { tenant: 't-acme', workspace: 'w-core', project: 'orders' }
  await store.transaction(async (tx) => {
    await writeProject(tx, ref, {
      id: ref.project,
      title: 'Orders',
      environments: {},
      settings: { saveRetention: 50 },
      createdBy: 'u-owner',
      createdAt: '2026-11-26T00:00:00.000Z',
      version: 1
    })
  })
  return {
    store,
    presets: new PresetService(store),
    tree: new ProjectTreeStore(),
    ref
  }
}

/** Reads a UTF-8 file from a project tree by path. */
async function readTreeText(
  store: CatalogStore,
  tree: ProjectTreeStore,
  ref: IProjectRef,
  path: string
): Promise<string | undefined> {
  /** Tree head snapshot. */
  const head = await tree.readHead(store.kv, prefixOf(ref))
  /** File entry. */
  const entry = head.files[path]
  if (entry === undefined) return undefined
  /** Raw blob bytes. */
  const bytes = await tree.readBlob(store.kv, prefixOf(ref), entry.hash)
  return bytes === null ? undefined : new TextDecoder().decode(bytes)
}

/** Finds a diff entry by relative file path. */
function diffByPath(diffs: readonly IPresetFileDiff[], path: string): IPresetFileDiff | undefined {
  for (const item of diffs) if (item.path === path) return item
  return undefined
}

/** Collects preset ids from a preset list. */
function presetIds(items: readonly IPresetRecord[]): string[] {
  /** Collected ids. */
  const out: string[] = []
  for (const item of items) out.push(item.id)
  return out
}

describe('versioned project presets, diff preview, and history recording', () => {
  it('generates consistent config/theme/components, isolates existing projects on update, previews diffs, and records apply history', async () => {
    /** Isolated store, preset service, tree store, and target project. */
    const { store, presets, tree, ref } = await openPresetFixture()

    /** Create preset v1 (`radix-nova`, `baseColor: zinc`, `radius: 0.5rem`, card/table/select). */
    const v1 = await presets.create({
      id: 'nova-zinc',
      name: 'Nova Zinc',
      scope: { level: 'platform' },
      shadcn: {
        style: 'radix-nova',
        base: 'radix',
        baseColor: 'zinc',
        iconLibrary: 'lucide',
        radius: '0.5rem',
        rtl: false
      },
      tailwind: {
        lightVars: { '--background': '#ffffff', '--foreground': '#09090b' },
        darkVars: { '--background': '#09090b', '--foreground': '#fafafa' },
        themeTokens: { '--font-sans': 'Inter, sans-serif' }
      },
      components: ['card', 'table', 'select'],
      defaultPlugins: ['router', 'query-tanstack'],
      updatedAt: '2026-11-26T01:00:00.000Z'
    })
    expect(v1.version).toBe(1)
    expect(v1.active).toBe(true)

    // Apply v1 when initializing the project.
    const appliedV1 = await presets.applyToProject(ref, v1, 'u-alice', '2026-11-26T01:01:00.000Z')
    expect(appliedV1.preset).toEqual({ id: 'nova-zinc', version: 1 })
    expect(appliedV1.push.rev).toBe(1)

    // Verify generated `components.json`, `src/theme.css`, `part.config.ts`, and project record.
    const componentsJsonText = await readTreeText(store, tree, ref, 'components.json')
    expect(componentsJsonText).toBeDefined()
    /** Parsed `components.json`. */
    const componentsJson = JSON.parse(componentsJsonText as string) as {
      readonly style: string
      readonly base: string
      readonly iconLibrary: string
      readonly tailwind: { readonly baseColor: string; readonly css: string }
    }
    expect(componentsJson.style).toBe('radix-nova')
    expect(componentsJson.base).toBe('radix')
    expect(componentsJson.iconLibrary).toBe('lucide')
    expect(componentsJson.tailwind.baseColor).toBe('zinc')

    /** Generated Tailwind theme CSS. */
    const themeCssV1 = (await readTreeText(store, tree, ref, 'src/theme.css')) ?? ''
    expect(themeCssV1).toContain('--radius: 0.5rem;')
    expect(themeCssV1).toContain('--background: #ffffff;')
    expect(themeCssV1).toContain('--background: #09090b;')
    expect(themeCssV1).toContain('@theme')

    /** Generated `part.config.ts`. */
    const partConfigV1 = (await readTreeText(store, tree, ref, 'part.config.ts')) ?? ''
    expect(partConfigV1).toContain('id: "nova-zinc"')
    expect(partConfigV1).toContain('version: 1')
    expect(partConfigV1).toContain('["card","table","select"]')
    expect(partConfigV1).toContain('["router","query-tanstack"]')

    /** Stored project record carries preset id and version 1. */
    const projectAfterV1 = await readProject(store.kv, prefixOf(ref))
    expect(projectAfterV1.preset).toEqual({ id: 'nova-zinc', version: 1 })

    // Modify preset to v2: existing project must remain completely untouched.
    const v2 = await presets.update(
      { level: 'platform' },
      'nova-zinc',
      {
        shadcn: { ...v1.shadcn, radius: '0.75rem' },
        components: ['card', 'table', 'select', 'dialog']
      },
      '2026-11-26T01:05:00.000Z'
    )
    expect(v2.version).toBe(2)

    expect((await readProject(store.kv, prefixOf(ref))).preset).toEqual({
      id: 'nova-zinc',
      version: 1
    })
    expect((await tree.readHead(store.kv, prefixOf(ref))).rev).toBe(1)
    expect(await readTreeText(store, tree, ref, 'src/theme.css')).toContain('--radius: 0.5rem;')

    // Preview diff before confirming: reports exact before/after diffs without writing anything.
    const diffs = await presets.previewDiff(ref, v2)
    /** Diff entry for `src/theme.css`. */
    const themeDiff = diffByPath(diffs, 'src/theme.css')
    /** Diff entry for `part.config.ts`. */
    const configDiff = diffByPath(diffs, 'part.config.ts')
    /** Diff entry for `components.json`. */
    const componentsDiff = diffByPath(diffs, 'components.json')
    expect(themeDiff?.status).toBe('modified')
    expect(themeDiff?.before).toContain('--radius: 0.5rem;')
    expect(themeDiff?.after).toContain('--radius: 0.75rem;')
    expect(configDiff?.status).toBe('modified')
    expect(configDiff?.before).toContain('version: 1')
    expect(configDiff?.after).toContain('version: 2')
    expect(componentsDiff?.status).toBe('unchanged')

    // Preview must not have mutated project tree rev, preset stamp, or history.
    expect((await tree.readHead(store.kv, prefixOf(ref))).rev).toBe(1)
    expect((await readProject(store.kv, prefixOf(ref))).preset?.version).toBe(1)
    expect(await presets.listHistory(ref)).toHaveLength(1)

    // Confirm and apply v2: writes updated files, advances preset version, and records history.
    const appliedV2 = await presets.applyToProject(ref, v2, 'u-bob', '2026-11-26T01:10:00.000Z')
    expect(appliedV2.preset).toEqual({ id: 'nova-zinc', version: 2 })
    expect(appliedV2.push.rev).toBe(2)
    expect(await readTreeText(store, tree, ref, 'src/theme.css')).toContain('--radius: 0.75rem;')
    expect(await readTreeText(store, tree, ref, 'part.config.ts')).toContain('"dialog"')

    /** Recorded preset application history on the project. */
    const history = await presets.listHistory(ref)
    expect(history).toHaveLength(2)
    expect(history[0]?.reason).toBe('preset.apply:nova-zinc@v1')
    expect(history[0]?.actor).toBe('u-alice')
    expect(history[1]?.reason).toBe('preset.apply:nova-zinc@v2')
    expect(history[1]?.actor).toBe('u-bob')
    expect(history[1]?.changed).toContain('src/theme.css')
    expect(history[1]?.changed).toContain('part.config.ts')

    // Duplicating and deactivating presets work cleanly without affecting existing projects.
    const cloned = await presets.duplicate(
      { level: 'platform' },
      'nova-zinc',
      { scope: { level: 'tenant', tenant: 't-acme' }, id: 'acme-zinc', name: 'Acme Zinc' },
      '2026-11-26T01:12:00.000Z'
    )
    expect(cloned.version).toBe(1)
    expect(cloned.shadcn.radius).toBe('0.75rem')
    expect(presetIds(await presets.list('t-acme'))).toContain('acme-zinc')

    const deactivated = await presets.deactivate(
      { level: 'tenant', tenant: 't-acme' },
      'acme-zinc',
      '2026-11-26T01:15:00.000Z'
    )
    expect(deactivated.active).toBe(false)
  })
})
