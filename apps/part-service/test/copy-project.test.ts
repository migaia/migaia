/**
 * Acceptance tests for atomic project copying: preserves source tree, metadata, assets, and
 * environment definitions while excluding members, grants, tokens, builds, and audit logs; records
 * `upstream` and merges upstream metadata changes via `partom pull --upstream`; rolls back cleanly
 * when mid-copy errors occur.
 */
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { DeliveryBuildService } from '../src/build/index.ts'
import { copyProject } from '../src/copy.ts'
import { PartCatalogErrorCode } from '../src/error-code.ts'
import { CatalogFailure, Code } from '../src/failure.ts'
import { prefixOf, readProject, type IProjectRef } from '../src/project-core.ts'
import { StoreKey } from '../src/text.ts'
import { codeOf, Org } from './org.ts'

/** Open fixtures and temp dirs cleaned up after each test. */
const cleanups: (() => Promise<void> | void)[] = []

afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup()
})

/** Opens an `Org` fixture and registers its cleanup. */
async function openOrg(): Promise<Org> {
  /** Fresh catalog fixture. */
  const org = await Org.open()
  cleanups.push(() => org.close())
  return org
}

/** Creates a temporary directory registered for removal after each test. */
function makeTempDir(prefix: string): string {
  /** Temp directory path. */
  const dir = mkdtempSync(join(tmpdir(), prefix))
  cleanups.push(() => {
    rmSync(dir, { recursive: true, force: true })
  })
  return dir
}

/** Starts an ephemeral HTTP server exposing `org`'s catalog routes and registers teardown. */
function startCatalogHttpServer(org: Org): string {
  /** Ephemeral local server bound to port 0. */
  const server = Bun.serve({
    port: 0,
    fetch: (request) => org.h.service.server.handle(request, '127.0.0.1')
  })
  cleanups.push(() => {
    server.stop(true)
  })
  return `http://127.0.0.1:${server.port}`
}

/** Fast deterministic build runner used to seed one source project build before copying. */
async function seedSourceBuildRunner(): Promise<{
  readonly artifactBytes: Uint8Array
  readonly logs: readonly string[]
}> {
  return {
    artifactBytes: new TextEncoder().encode('src-bundle-v1'),
    logs: ['source build ok']
  }
}

/** Hook that simulates a mid-copy transaction fault to prove atomic rollback. */
function throwSimulatedCopyFault(): never {
  throw new CatalogFailure(Code.copyFailed)
}

/** Collects sorted paths from a tree listing response. */
function sortedPaths(files: readonly { readonly path: string }[]): string[] {
  /** Collected file paths. */
  const out: string[] = []
  for (const file of files) out.push(file.path)
  return out.sort()
}

/** Absolute path to the workspace `partom` CLI entry script. */
const PARTOM_CLI = resolve(import.meta.dirname, '../../../packages/partom-cli/src/cli.ts')

/** Runs `partom` in an async subprocess so the in-process `Bun.serve` event loop stays responsive. */
function runPartom(
  args: readonly string[],
  envExtra: Readonly<Record<string, string>>
): Promise<{ readonly status: number | null; readonly stdout: string; readonly stderr: string }> {
  /** Deferred result resolved on child process exit. */
  const deferred = Promise.withResolvers<{
    readonly status: number | null
    readonly stdout: string
    readonly stderr: string
  }>()
  /** Spawned CLI subprocess. */
  const child = spawn(process.execPath, [PARTOM_CLI, ...args], {
    env: { ...process.env, ...envExtra },
    stdio: ['ignore', 'pipe', 'pipe']
  })
  /** Collected stdout chunks. */
  const stdoutChunks: string[] = []
  /** Collected stderr chunks. */
  const stderrChunks: string[] = []
  child.stdout?.setEncoding('utf8')
  child.stderr?.setEncoding('utf8')
  child.stdout?.on('data', (chunk: string) => {
    stdoutChunks.push(chunk)
  })
  child.stderr?.on('data', (chunk: string) => {
    stderrChunks.push(chunk)
  })
  child.on('error', (error) => {
    deferred.reject(error)
  })
  child.on('close', (status) => {
    deferred.resolve({ status, stdout: stdoutChunks.join(''), stderr: stderrChunks.join('') })
  })
  return deferred.promise
}

describe('atomic project copy, upstream merge, and rollback', () => {
  it('copies source and metadata without grants, tokens, builds, or audit and merges upstream changes via pull --upstream', async () => {
    /** Tenant fixture with owner, source project `shop/site`, and target workspace `ops`. */
    const org = await openOrg()
    /** Member granted read access ONLY on `shop/site` (must not inherit access to copy). */
    const siteOnlyMember = await org.member('site-reader@x.io', [
      { scope: { workspace: 'shop', project: 'site' }, access: 'read' }
    ])
    /** Personal access token scoped strictly to `shop/site` (must not work on copy). */
    const siteOnlyPatRes = await org.h.call(
      'auth.createPersonalToken',
      {
        label: 'site-pat',
        access: 'read',
        expiresInDays: 1,
        scope: { workspace: 'shop', project: 'site' }
      },
      { session: org.owner.session, tenant: org.tenant }
    )
    expect(siteOnlyPatRes.status).toBe(200)
    /** Narrowed bearer token for `shop/site`. */
    const siteOnlyPat = siteOnlyPatRes.body.output.token as string
    /** Full write token for `partom pull` / `partom pull --upstream`. */
    const ownerPat = await org.pat(org.owner, 'write')

    /** Source project coordinates and HTTP base path. */
    const srcRef: IProjectRef = { tenant: org.tenant, workspace: 'shop', project: 'site' }
    const srcBase = `/t/${org.tenant}/w/shop/p/site`

    // Configure environment definition on `shop/site` and push source tree + metadata.
    await org.ok('org.updateProject', {
      project: 'site',
      expectedVersion: 1,
      environments: { dev: { previewUrl: 'http://127.0.0.1:5175' } }
    })
    const initialPush = await org.h.request(
      'PUT',
      `${srcBase}/tree`,
      {
        base: 0,
        changes: [
          {
            path: 'pages/home.json',
            content: JSON.stringify({ id: 'home', title: 'Orders', theme: 'light' }, null, 2)
          },
          { path: 'stores/ui.ts', content: 'export const initial = { tab: "all" }\n' },
          {
            path: 'part.libs.lock.json',
            content: JSON.stringify({ version: 1, libraries: { 'acme-ui': { rev: 2 } } }, null, 2)
          }
        ]
      },
      { session: org.owner.session }
    )
    expect(initialPush.status).toBe(200)

    // Seed an active asset and a published build on `shop/site` (assets copy; builds do not).
    await org.h.store.kv.put(StoreKey.p.asset(prefixOf(srcRef), 'sha-hero'), {
      hash: 'sha-hero',
      name: 'hero.png',
      type: 'image/png',
      size: 4,
      createdBy: org.owner.id,
      createdAt: '2026-11-26T00:00:00.000Z',
      version: 1
    })
    await org.h.store.kv.putBytes(
      `${prefixOf(srcRef)}/asset-bytes/sha-hero`,
      new Uint8Array([9, 8, 7, 6])
    )
    /** Delivery build service used to seed one published build on source project. */
    const delivery = new DeliveryBuildService(org.h.store)
    /** Build on source project that must NOT be copied to target. */
    const srcBuild = await delivery.enqueueBuild(srcRef, {
      rev: 1,
      actor: org.owner.id,
      now: '2026-11-26T00:01:00.000Z',
      runner: seedSourceBuildRunner
    })
    await delivery.publishToEnv(
      srcRef,
      'dev',
      srcBuild.id,
      org.owner.id,
      '2026-11-26T00:01:05.000Z'
    )

    // Copy `shop/site` into `ops/site-copy`.
    const copied = await org.h.request(
      'POST',
      `${srcBase}/copy`,
      { name: 'site-copy', title: 'Site Copy', workspace: 'ops' },
      { session: org.owner.session }
    )
    expect(copied.status).toBe(200)
    expect(copied.body.copiedFiles).toBe(3)
    expect(copied.body.copiedAssets).toBe(1)
    /** Copied project record returned by `POST /copy`. */
    const copiedProject = copied.body.project as {
      readonly upstream?: {
        readonly tenant: string
        readonly workspace: string
        readonly project: string
        readonly rev: number
      }
      readonly environments?: { readonly dev?: { readonly previewUrl?: string } }
    }
    expect(copiedProject.upstream).toEqual({
      tenant: org.tenant,
      workspace: 'shop',
      project: 'site',
      rev: 1
    })
    expect(copiedProject.environments?.dev?.previewUrl).toBe('http://127.0.0.1:5175')

    /** Copied project HTTP base path. */
    const copyBase = `/t/${org.tenant}/w/ops/p/site-copy`

    // Source files & metadata exist on the copied project.
    const copyTree = await org.h.request('GET', `${copyBase}/tree`, undefined, {
      session: org.owner.session
    })
    expect(copyTree.status).toBe(200)
    expect(sortedPaths(copyTree.body.files as { path: string }[])).toEqual([
      'pages/home.json',
      'part.libs.lock.json',
      'stores/ui.ts'
    ])

    // Grants, project-scoped tokens, builds/env pointers, and audit logs are NOT copied.
    const memberCopyRead = await org.h.request('GET', `${copyBase}/tree`, undefined, {
      session: siteOnlyMember.session
    })
    expect(memberCopyRead.status).toBe(404)
    expect(codeOf(memberCopyRead)).toBe(PartCatalogErrorCode.scopeNotFound)

    const tokenCopyRead = await org.h.request('GET', `${copyBase}/tree`, undefined, {
      bearer: siteOnlyPat,
      origin: null
    })
    expect(tokenCopyRead.status).toBe(404)
    expect(codeOf(tokenCopyRead)).toBe(PartCatalogErrorCode.scopeNotFound)

    const copyBuilds = await org.h.request('GET', `${copyBase}/builds`, undefined, {
      session: org.owner.session
    })
    expect(copyBuilds.status).toBe(200)
    expect(copyBuilds.body.builds).toEqual([])
    expect(copyBuilds.body.envs).toEqual({})

    const copyAudit = await org.read(
      'audit.list',
      { project: 'site-copy' },
      org.owner.session,
      'ops'
    )
    expect(copyAudit.items).toEqual([])

    /** Live local catalog URL backing `partom pull --upstream`. */
    const serviceUrl = startCatalogHttpServer(org)

    /** Local checkout directory of `ops/site-copy`. */
    const localCopyDir = makeTempDir('part-copy-local-')
    writeFileSync(
      join(localCopyDir, 'part.project.json'),
      JSON.stringify(
        {
          org: org.tenant,
          workspace: 'ops',
          project: 'site-copy',
          upstream: {
            org: org.tenant,
            workspace: 'shop',
            project: 'site',
            rev: 1
          }
        },
        null,
        2
      )
    )

    // Initial pull establishes `.partom-sync/state.json` base revisions for 3-way JSON merge.
    const initialPull = await runPartom(
      ['pull', '--project', localCopyDir, '--service', serviceUrl],
      {
        PARTOM_TOKEN: ownerPat
      }
    )
    expect(initialPull.status).toBe(0)
    expect(existsSync(join(localCopyDir, 'pages', 'home.json'))).toBe(true)

    // Edit `pages/home.json` locally while upstream `shop/site` adds `upstreamBanner` + new file.
    writeFileSync(
      join(localCopyDir, 'pages', 'home.json'),
      JSON.stringify({ id: 'home', title: 'Copied Orders', theme: 'light' }, null, 2)
    )
    const upstreamPush = await org.h.request(
      'PUT',
      `${srcBase}/tree`,
      {
        base: 1,
        changes: [
          {
            path: 'pages/home.json',
            content: JSON.stringify(
              { id: 'home', title: 'Orders', theme: 'light', upstreamBanner: 'v2' },
              null,
              2
            )
          },
          { path: 'parts/banner.tsx', content: 'export const Banner = () => "v2"\n' }
        ]
      },
      { session: org.owner.session }
    )
    expect(upstreamPush.status).toBe(200)

    // Run real `partom pull --upstream` and verify non-conflicting metadata merge + new upstream file.
    const upstreamPull = await runPartom(
      ['pull', '--upstream', '--project', localCopyDir, '--service', serviceUrl],
      { PARTOM_TOKEN: ownerPat }
    )
    expect(upstreamPull.status).toBe(0)
    /** Merged local `pages/home.json` document. */
    const mergedHome = JSON.parse(
      readFileSync(join(localCopyDir, 'pages', 'home.json'), 'utf8')
    ) as Record<string, unknown>
    expect(mergedHome).toEqual({
      id: 'home',
      title: 'Copied Orders',
      theme: 'light',
      upstreamBanner: 'v2'
    })
    expect(readFileSync(join(localCopyDir, 'parts', 'banner.tsx'), 'utf8')).toBe(
      'export const Banner = () => "v2"\n'
    )
  })

  it('rolls back atomically leaving zero keys when a mid-copy fault occurs', async () => {
    /** Tenant fixture with source files and assets. */
    const org = await openOrg()
    /** Source project reference and prefix. */
    const srcRef: IProjectRef = { tenant: org.tenant, workspace: 'shop', project: 'site' }
    const dstRef: IProjectRef = { tenant: org.tenant, workspace: 'ops', project: 'aborted-copy' }
    const srcBase = `/t/${org.tenant}/w/shop/p/site`

    const pushed = await org.h.request(
      'PUT',
      `${srcBase}/tree`,
      {
        base: 0,
        changes: [{ path: 'pages/home.json', content: '{"id":"home"}' }]
      },
      { session: org.owner.session }
    )
    expect(pushed.status).toBe(200)
    await org.h.store.kv.put(StoreKey.p.asset(prefixOf(srcRef), 'sha-a1'), {
      hash: 'sha-a1',
      name: 'a1.png',
      type: 'image/png',
      size: 2,
      createdBy: org.owner.id,
      createdAt: '2026-11-26T00:00:00.000Z',
      version: 1
    })
    await org.h.store.kv.putBytes(`${prefixOf(srcRef)}/asset-bytes/sha-a1`, new Uint8Array([1, 2]))

    // Simulated mid-copy crash inside transaction must roll back every written key.
    await expect(
      copyProject(org.h.store, {
        source: srcRef,
        target: { ...dstRef, title: 'Aborted Copy' },
        actor: org.owner.id,
        now: '2026-11-26T00:05:00.000Z',
        beforeCommit: throwSimulatedCopyFault
      })
    ).rejects.toMatchObject({ code: PartCatalogErrorCode.copyFailed })

    expect(await readProject(org.h.store.kv, prefixOf(dstRef))).toBeUndefined()
    /** Every key remaining under the aborted target prefix (must be empty). */
    const leftoverKeys = await org.h.store.kv.scan(`${prefixOf(dstRef)}/`)
    expect(leftoverKeys).toEqual([])
    expect(
      await org.h.store.kv.json(
        StoreKey.projectIndex(dstRef.tenant, dstRef.workspace, dstRef.project)
      )
    ).toBeUndefined()
  })
})
