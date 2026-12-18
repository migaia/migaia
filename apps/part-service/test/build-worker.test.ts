/**
 * Acceptance tests for the isolated server-side build worker: succeeds with artifact hash and logs,
 * strips metadata and config from static production artifacts, blocks non-allowlisted outbound
 * network requests inside the child process, and kills timed-out builds while leaving environment
 * pointers unchanged.
 */
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { DeliveryBuildService } from '../src/build/index.ts'
import { BuildStatus, type IBuildRecord } from '../src/build/records.ts'
import { PartCatalogErrorCode } from '../src/error-code.ts'
import { prefixOf, writeProject, type IProjectRef } from '../src/project-core.ts'
import { ProjectTreeStore } from '../src/project-tree/index.ts'
import { CatalogStore } from '../src/store.ts'

/** Cleanups executed after each test. */
const cleanups: (() => Promise<void> | void)[] = []

afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup()
})

/** Opens an isolated SQLite catalog store with one seeded project. */
async function openCatalogProject(): Promise<{
  readonly store: CatalogStore
  readonly tree: ProjectTreeStore
  readonly delivery: DeliveryBuildService
  readonly ref: IProjectRef
}> {
  /** Temporary SQLite data directory. */
  const dir = mkdtempSync(join(tmpdir(), 'part-service-build-test-'))
  /** Opened SQLite store. */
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
    tree: new ProjectTreeStore(),
    delivery: new DeliveryBuildService(store),
    ref
  }
}

/** Starts a local loopback HTTP endpoint standing in for an external dependency mirror. */
function startMockMirror(): { readonly host: string; readonly count: () => number } {
  /** Number of HTTP requests observed by the mock mirror. */
  let hits = 0
  /** Ephemeral local server. */
  const server = Bun.serve({
    port: 0,
    fetch: () => {
      hits += 1
      return new Response('registry-package-ok')
    }
  })
  cleanups.push(() => {
    server.stop(true)
  })
  return { host: `127.0.0.1:${server.port}`, count: () => hits }
}

/** True when any captured log line includes `needle`. */
function hasLogContaining(logs: readonly string[], needle: string): boolean {
  for (const line of logs) if (line.includes(needle)) return true
  return false
}

/** Finds the first failed build record in `builds`. */
function findFailedBuild(builds: readonly IBuildRecord[]): IBuildRecord | undefined {
  for (const item of builds) if (item.status === BuildStatus.failed) return item
  return undefined
}

describe('isolated child-process build worker', () => {
  it('succeeds with artifact hash and logs while stripping metadata and configuration from static output', async () => {
    /** Isolated store, tree, and build service. */
    const { store, tree, delivery, ref } = await openCatalogProject()
    /** UTF-8 encoder. */
    const enc = new TextEncoder()

    // Push project files mixing runtime component code with config and page metadata.
    await tree.putTree(store.kv, prefixOf(ref), {
      base: 0,
      changes: [
        {
          path: 'part.project.json',
          bytes: enc.encode('{"org":"acme","project":"orders","sentinel":"PROJECT_META_SECRET"}')
        },
        {
          path: 'part.config.ts',
          bytes: enc.encode(
            'export default { preset: "nova-zinc", internalToken: "CONFIG_SENTINEL_999" }\n'
          )
        },
        {
          path: 'pages/orders.json',
          bytes: enc.encode(
            JSON.stringify({
              id: 'orders',
              route: '/',
              metaKey: 'PAGE_METADATA_SENTINEL',
              root: {
                id: 'card-1',
                part: 'order-card',
                props: { title: 'Orders' }
              }
            })
          )
        },
        {
          path: 'parts/order-card/index.tsx',
          bytes: enc.encode(
            [
              "import { definePart } from '@migaia/part-host'",
              'export default definePart({',
              "  component: 'OrderCard',",
              '  props: { title: "string" },',
              '  metaSentinel: "DEFINE_PART_METADATA_SENTINEL"',
              '})',
              'export function OrderCard(props: { readonly title?: string }) {',
              '  return <section data-part="OrderCard">{props.title}</section>',
              '}'
            ].join('\n')
          )
        }
      ],
      actor: 'u-alice',
      now: '2026-11-26T01:00:00.000Z'
    })

    /** Real child-process build executed without any custom runner override. */
    const build = await delivery.enqueueBuild(ref, {
      rev: 1,
      actor: 'u-alice',
      now: '2026-11-26T01:01:00.000Z'
    })
    expect(build.status).toBe(BuildStatus.succeeded)
    expect(build.artifactHash).toMatch(/^[0-9a-f]{64}$/)
    expect(build.logs.length).toBeGreaterThan(0)
    expect(hasLogContaining(build.logs, 'static prod app')).toBe(true)

    /** Stored production bundle bytes (`part-static-site-v1` JSON manifest). */
    const artifact = await delivery.readArtifact(ref, build.artifactHash as string)
    expect(artifact).not.toBeNull()
    /** Decoded static production manifest text. */
    const manifestRaw = new TextDecoder().decode(artifact as Uint8Array)
    const manifest = JSON.parse(manifestRaw) as {
      readonly kind: string
      readonly files: readonly { readonly path: string; readonly bytesBase64: string }[]
    }
    expect(manifest.kind).toBe('part-static-site-v1')
    /** Concatenated decoded contents of every emitted asset in the static site bundle. */
    const decodedFilesText = manifest.files
      .map((f) => Buffer.from(f.bytesBase64, 'base64').toString('utf8'))
      .join('\n')
    expect(decodedFilesText).toContain('OrderCard')
    // Zero metadata or configuration strings may appear in the manifest or any emitted asset.
    for (const haystack of [manifestRaw, decodedFilesText]) {
      expect(haystack).not.toContain('PROJECT_META_SECRET')
      expect(haystack).not.toContain('CONFIG_SENTINEL_999')
      expect(haystack).not.toContain('PAGE_METADATA_SENTINEL')
      expect(haystack).not.toContain('DEFINE_PART_METADATA_SENTINEL')
      expect(haystack).not.toContain('definePart')
      expect(haystack).not.toContain('part.project.json')
      expect(haystack).not.toContain('part.config.ts')
    }
  })

  it('fails when a build script accesses a host outside the allowlist and succeeds when allowlisted', async () => {
    /** Isolated store, tree, and build service. */
    const { store, tree, delivery, ref } = await openCatalogProject()
    /** Local loopback HTTP mirror for allowlist verification. */
    const mirror = startMockMirror()
    /** UTF-8 encoder. */
    const enc = new TextEncoder()

    await tree.putTree(store.kv, prefixOf(ref), {
      base: 0,
      changes: [
        {
          path: 'part.build.ts',
          bytes: enc.encode(
            [
              'export default async function build() {',
              `  const res = await fetch('http://${mirror.host}/pkg')`,
              '  return await res.text()',
              '}'
            ].join('\n')
          )
        }
      ],
      actor: 'u-alice',
      now: '2026-11-26T02:00:00.000Z'
    })

    // Disallowed host: child network guard rejects before opening a connection.
    await expect(
      delivery.enqueueBuild(ref, {
        rev: 1,
        actor: 'u-alice',
        now: '2026-11-26T02:01:00.000Z',
        allowedHosts: ['registry.npmjs.org']
      })
    ).rejects.toMatchObject({ code: PartCatalogErrorCode.buildFailed })
    expect(mirror.count()).toBe(0)

    /** Persisted build records after blocked network attempt. */
    const afterBlocked = await delivery.listBuilds(ref)
    expect(afterBlocked).toHaveLength(1)
    expect(afterBlocked[0]?.status).toBe(BuildStatus.failed)
    expect(afterBlocked[0]?.artifactHash).toBeUndefined()
    expect(hasLogContaining(afterBlocked[0]?.logs ?? [], 'network access blocked')).toBe(true)

    // Allowlisted host: child process can fetch and succeeds.
    const allowedBuild = await delivery.enqueueBuild(ref, {
      rev: 1,
      actor: 'u-alice',
      now: '2026-11-26T02:02:00.000Z',
      allowedHosts: [mirror.host]
    })
    expect(allowedBuild.status).toBe(BuildStatus.succeeded)
    expect(mirror.count()).toBe(1)
    /** Stored artifact fetched from allowlisted mirror. */
    const bytes = await delivery.readArtifact(ref, allowedBuild.artifactHash as string)
    expect(new TextDecoder().decode(bytes as Uint8Array)).toBe('registry-package-ok')
  })

  it('aborts timed-out child builds and leaves environment pointers untouched', async () => {
    /** Isolated store, tree, and build service. */
    const { store, tree, delivery, ref } = await openCatalogProject()
    /** UTF-8 encoder. */
    const enc = new TextEncoder()

    // First build succeeds and publishes to `dev`.
    await tree.putTree(store.kv, prefixOf(ref), {
      base: 0,
      changes: [{ path: 'parts/ok.ts', bytes: enc.encode('export const ok = true\n') }],
      actor: 'u-alice',
      now: '2026-11-26T03:00:00.000Z'
    })
    /** Good baseline build published to `dev`. */
    const baseline = await delivery.enqueueBuild(ref, {
      rev: 1,
      actor: 'u-alice',
      now: '2026-11-26T03:00:30.000Z'
    })
    await delivery.publishToEnv(ref, 'dev', baseline.id, 'u-alice', '2026-11-26T03:00:40.000Z')

    // Push a hanging build script that exceeds `timeoutMs`.
    await tree.putTree(store.kv, prefixOf(ref), {
      base: 1,
      changes: [
        {
          path: 'part.build.ts',
          bytes: enc.encode(
            [
              'export default async function build() {',
              '  await new Promise((resolve) => setTimeout(resolve, 15000))',
              '  return "never"',
              '}'
            ].join('\n')
          )
        }
      ],
      actor: 'u-alice',
      now: '2026-11-26T03:01:00.000Z'
    })

    /** Start timestamp proving timeout termination is prompt. */
    const startedAt = Date.now()
    await expect(
      delivery.enqueueBuild(ref, {
        rev: 2,
        actor: 'u-alice',
        now: '2026-11-26T03:01:30.000Z',
        timeoutMs: 180
      })
    ).rejects.toMatchObject({ code: PartCatalogErrorCode.buildFailed })
    expect(Date.now() - startedAt).toBeLessThan(5000)

    /** Failed build record must hold timeout logs and zero artifact hash. */
    const builds = await delivery.listBuilds(ref)
    /** Timed-out build record. */
    const failed = findFailedBuild(builds)
    expect(failed).toBeDefined()
    expect(failed?.artifactHash).toBeUndefined()
    expect(hasLogContaining(failed?.logs ?? [], 'timed out')).toBe(true)

    // `dev` pointer must remain pinned to `baseline`.
    const envState = await delivery.getEnvState(ref)
    expect(envState.pointers.dev?.buildId).toBe(baseline.id)
    expect(envState.pointers.dev?.artifactHash).toBe(baseline.artifactHash)
  })
})
