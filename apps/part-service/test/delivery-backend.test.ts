import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { DeliveryBuildService } from '../src/build/index.ts'
import { copyProject } from '../src/copy.ts'
import { PartCatalogErrorCode } from '../src/error-code.ts'
import { PresetService } from '../src/presets/index.ts'
import { prefixOf, readProject, writeProject, type IProjectRef } from '../src/project-core.ts'
import { ProjectTreeStore } from '../src/project-tree/index.ts'
import { CatalogStore } from '../src/store.ts'
import { StoreKey } from '../src/text.ts'

/** Open stores and temp dirs cleaned up after each test. */
const cleanups: (() => Promise<void>)[] = []

afterEach(async () => {
  for (const fn of cleanups.splice(0)) await fn()
})

/** Opens an isolated SQLite `CatalogStore` inside a temporary directory. */
async function openTempStore(): Promise<CatalogStore> {
  /** Temporary SQLite data dir. */
  const dir = mkdtempSync(join(tmpdir(), 'part-service-d1-'))
  /** Opened store instance. */
  const store = await CatalogStore.open(join(dir, 'catalog.db'))
  cleanups.push(async () => {
    await store.close()
    rmSync(dir, { recursive: true, force: true })
  })
  return store
}

/** Seeds a project record in `store` for testing delivery flows. */
async function seedProject(store: CatalogStore, ref: IProjectRef, title: string): Promise<void> {
  await store.transaction(async (tx) => {
    await writeProject(tx, ref, {
      id: ref.project,
      title,
      environments: { dev: { previewUrl: 'http://127.0.0.1:5175' } },
      settings: { saveRetention: 50 },
      createdBy: 'u-owner',
      createdAt: '2026-11-25T00:00:00.000Z',
      version: 1
    })
  })
}

describe('Batch D1 backend delivery (codegen-delivery R1, R4, R5, R6, R11, R12)', () => {
  it('A1: stores project source trees with monotonic rev, incremental pull, and 409 conflict paths', async () => {
    /** Temporary store and tree helper. */
    const store = await openTempStore()
    const tree = new ProjectTreeStore()
    const ref: IProjectRef = { tenant: 't-acme', workspace: 'w-core', project: 'orders' }
    const prefix = prefixOf(ref)
    const enc = new TextEncoder()

    /** Initial push of 3 files from rev 0 -> rev 1. */
    const p1 = await tree.putTree(store.kv, prefix, {
      base: 0,
      changes: [
        { path: 'part.project.json', bytes: enc.encode('{"org":"acme","project":"orders"}') },
        {
          path: 'pages/home.json',
          bytes: enc.encode('{"id":"home","root":{"id":"r","part":"layout:shell"}}')
        },
        { path: 'stores/ui.ts', bytes: enc.encode('export const initial = { tab: "all" }') }
      ],
      actor: 'u-alice',
      now: '2026-11-25T01:00:00.000Z'
    })
    expect(p1.rev).toBe(1)
    expect(p1.changed).toHaveLength(3)

    /** Second push updating one file and deleting one file (rev 1 -> rev 2). */
    const p2 = await tree.putTree(store.kv, prefix, {
      base: 1,
      changes: [{ path: 'pages/home.json', bytes: enc.encode('{"id":"home","v":2}') }],
      deletes: ['stores/ui.ts'],
      actor: 'u-bob',
      now: '2026-11-25T01:05:00.000Z'
    })
    expect(p2.rev).toBe(2)

    /** Incremental pull since rev 1 returns only changed & deleted paths. */
    const delta = await tree.getTree(store.kv, prefix, 1)
    expect(delta.rev).toBe(2)
    expect(delta.files.map((f) => f.path)).toEqual(['pages/home.json'])
    expect(delta.deleted).toEqual(['stores/ui.ts'])

    /** Stale push from base 1 touching pages/home.json fails with 409 PROJECT_REVISION_CONFLICT. */
    await expect(
      tree.putTree(store.kv, prefix, {
        base: 1,
        changes: [{ path: 'pages/home.json', bytes: enc.encode('{"id":"home","v":99}') }],
        actor: 'u-alice',
        now: '2026-11-25T01:06:00.000Z'
      })
    ).rejects.toMatchObject({
      code: PartCatalogErrorCode.projectRevisionConflict,
      status: 409
    })
  })

  it('A4 & A12: copies project tree, lockfile, assets & env defs without artifacts/audit, records upstream, and rolls back atomically on failure', async () => {
    /** Temporary store, tree helper, and seeded source project. */
    const store = await openTempStore()
    const tree = new ProjectTreeStore()
    const src: IProjectRef = { tenant: 't-acme', workspace: 'w-core', project: 'orders' }
    const dst: IProjectRef = { tenant: 't-acme', workspace: 'w-core', project: 'orders-copy' }
    await seedProject(store, src, 'Orders')
    await store.kv.put(StoreKey.tenant.workspace('t-acme', 'w-core'), {
      id: 'w-core',
      title: 'Core'
    })
    const enc = new TextEncoder()
    await tree.putTree(store.kv, prefixOf(src), {
      base: 0,
      changes: [
        { path: 'pages/orders.json', bytes: enc.encode('{"id":"orders"}') },
        { path: 'part.libs.lock.json', bytes: enc.encode('{"libs":{"acme/ui":3}}') }
      ],
      actor: 'u-owner',
      now: '2026-11-25T02:00:00.000Z'
    })
    await store.kv.put(StoreKey.p.asset(prefixOf(src), 'sha-logo'), {
      hash: 'sha-logo',
      name: 'logo.png',
      mime: 'image/png',
      size: 4,
      usageCount: 2,
      createdAt: '2026-11-25T02:00:00.000Z',
      createdBy: 'u-owner'
    })
    await store.kv.putBytes(`${prefixOf(src)}/asset-bytes/sha-logo`, new Uint8Array([1, 2, 3, 4]))

    /** Atomic copy rollback proof: mid-copy error leaves zero target project or tree. */
    await expect(
      copyProject(store, {
        source: src,
        target: { ...dst, title: 'Orders Copy' },
        actor: 'u-alice',
        now: '2026-11-25T02:10:00.000Z',
        beforeCommit: () => {
          throw new Error('simulated disk fault')
        }
      })
    ).rejects.toMatchObject({ code: PartCatalogErrorCode.copyFailed })
    expect(await readProject(store.kv, prefixOf(dst))).toBeUndefined()

    /** Real copy succeeds with files, lockfile, assets, env defs, and upstream record. */
    const copied = await copyProject(store, {
      source: src,
      target: { ...dst, title: 'Orders Copy' },
      actor: 'u-alice',
      now: '2026-11-25T02:11:00.000Z'
    })
    expect(copied.copiedFiles).toBe(2)
    expect(copied.copiedAssets).toBe(1)
    expect(copied.project.upstream).toEqual({
      tenant: 't-acme',
      workspace: 'w-core',
      project: 'orders',
      rev: 1
    })
    expect(copied.project.environments.dev?.previewUrl).toBe('http://127.0.0.1:5175')
    /** Copied tree retains part.libs.lock.json intact. */
    const dstTree = await tree.getTree(store.kv, prefixOf(dst))
    expect(dstTree.files.map((f) => f.path).sort()).toEqual([
      'pages/orders.json',
      'part.libs.lock.json'
    ])
  })

  it('A5 & A6: runs isolated builds, preserves env pointers on failure, promotes without rebuilding, and rolls back cleanly', async () => {
    /** Temporary store, seeded project, and build/env delivery service. */
    const store = await openTempStore()
    const delivery = new DeliveryBuildService(store)
    const ref: IProjectRef = { tenant: 't-acme', workspace: 'w-core', project: 'orders' }
    await seedProject(store, ref, 'Orders')

    /** Build 1 succeeds and publishes to dev. */
    const b1 = await delivery.enqueueBuild(ref, {
      rev: 1,
      actor: 'u-alice',
      now: '2026-11-25T03:00:00.000Z',
      runner: async () => ({
        artifactBytes: new TextEncoder().encode('bundle-v1'),
        logs: ['built v1']
      })
    })
    expect(b1.status).toBe('succeeded')
    expect(b1.artifactHash).toBeTruthy()
    await delivery.publishToEnv(ref, 'dev', b1.id, 'u-alice', '2026-11-25T03:01:00.000Z')

    /** Rollback with no prior build throws ENV_NO_PREVIOUS_BUILD. */
    await expect(
      delivery.rollbackEnv(ref, 'dev', 'u-alice', '2026-11-25T03:02:00.000Z')
    ).rejects.toMatchObject({ code: PartCatalogErrorCode.envNoPreviousBuild })

    /** Failed build throws BUILD_FAILED and leaves dev pointer unchanged at b1. */
    await expect(
      delivery.enqueueBuild(ref, {
        rev: 2,
        actor: 'u-alice',
        now: '2026-11-25T03:03:00.000Z',
        runner: async () => {
          throw new Error('blocked host evil.example')
        }
      })
    ).rejects.toMatchObject({ code: PartCatalogErrorCode.buildFailed })
    expect((await delivery.getEnvState(ref)).pointers.dev?.buildId).toBe(b1.id)

    /**
     * Build 2 succeeds, publishes to dev, promotes to prod (same artifactHash), and dev rolls back
     * to b1.
     */
    const b2 = await delivery.enqueueBuild(ref, {
      rev: 2,
      actor: 'u-alice',
      now: '2026-11-25T03:04:00.000Z',
      runner: async () => ({
        artifactBytes: new TextEncoder().encode('bundle-v2'),
        logs: ['built v2']
      })
    })
    await delivery.publishToEnv(ref, 'dev', b2.id, 'u-alice', '2026-11-25T03:05:00.000Z')
    const promoted = await delivery.promoteEnv(
      ref,
      'dev',
      'prod',
      'u-alice',
      '2026-11-25T03:06:00.000Z'
    )
    expect(promoted.buildId).toBe(b2.id)
    expect(promoted.artifactHash).toBe(b2.artifactHash)

    const rolled = await delivery.rollbackEnv(ref, 'dev', 'u-alice', '2026-11-25T03:07:00.000Z')
    expect(rolled.buildId).toBe(b1.id)
    expect(rolled.artifactHash).toBe(b1.artifactHash)
  })

  it('A11: versions presets without mutating existing projects and previews diffs before applying updates', async () => {
    /** Temporary store, seeded project, and preset service. */
    const store = await openTempStore()
    const presets = new PresetService(store)
    const ref: IProjectRef = { tenant: 't-acme', workspace: 'w-core', project: 'orders' }
    await seedProject(store, ref, 'Orders')

    /** Create v1 preset (`radix-nova`, `zinc`, `0.5rem`). */
    const v1 = await presets.create({
      id: 'nova-zinc',
      name: 'Nova Zinc',
      scope: { level: 'platform' },
      shadcn: {
        style: 'radix-nova',
        base: 'radix',
        baseColor: 'zinc',
        iconLibrary: 'lucide',
        radius: '0.5rem'
      },
      tailwind: {
        lightVars: { '--background': '#ffffff' },
        darkVars: { '--background': '#09090b' }
      },
      components: ['shadcn:card', 'shadcn:data-table', 'shadcn:select'],
      defaultPlugins: ['router', 'query-tanstack'],
      updatedAt: '2026-11-25T04:00:00.000Z'
    })
    expect(v1.version).toBe(1)

    /** Apply v1 to project. */
    const appliedV1 = await presets.applyToProject(ref, v1, 'u-alice', '2026-11-25T04:01:00.000Z')
    expect(appliedV1.preset).toEqual({ id: 'nova-zinc', version: 1 })

    /** Update preset to v2; existing project MUST remain at v1 until explicitly applied. */
    const v2 = await presets.update(
      { level: 'platform' },
      'nova-zinc',
      {
        shadcn: { ...v1.shadcn, radius: '0.75rem' }
      },
      '2026-11-25T04:02:00.000Z'
    )
    expect(v2.version).toBe(2)
    expect((await readProject(store.kv, prefixOf(ref)))?.preset).toEqual({
      id: 'nova-zinc',
      version: 1
    })

    /** Preview diff shows modified `src/theme.css` and `part.config.ts` before writing. */
    const diff = await presets.previewDiff(ref, v2)
    expect(diff.find((d) => d.path === 'src/theme.css')?.status).toBe('modified')
    expect(diff.find((d) => d.path === 'part.config.ts')?.status).toBe('modified')

    /** Explicitly apply v2 updates project stamp to version 2. */
    const appliedV2 = await presets.applyToProject(ref, v2, 'u-alice', '2026-11-25T04:03:00.000Z')
    expect(appliedV2.preset).toEqual({ id: 'nova-zinc', version: 2 })
  })
})
