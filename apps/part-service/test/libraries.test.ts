/**
 * Acceptance tests for tenant- and workspace-scoped material libraries: pinned `latest` library
 * lockfiles remain unchanged until updated and recorded in history, workspace libraries are
 * invisible across workspaces, pushing a tenant library requires tenant-level permission, and
 * copying a project preserves library references and `part.libs.lock.json`.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { PartCatalogErrorCode } from '../src/error-code.ts'
import { LibraryService } from '../src/libraries.ts'
import { prefixOf, type IProjectRef } from '../src/project-core.ts'
import { ProjectTreeStore } from '../src/project-tree/index.ts'
import { codeOf, Org } from './org.ts'

/** Open fixtures closed after each test. */
const openFixtures: Org[] = []

afterEach(async () => {
  for (const org of openFixtures.splice(0)) await org.close()
})

/** Opens an isolated tenant fixture and registers cleanup. */
async function openOrg(): Promise<Org> {
  /** Fresh catalog fixture with `shop` and `ops` workspaces. */
  const org = await Org.open()
  openFixtures.push(org)
  return org
}

/** Reads a UTF-8 file from a project tree via HTTP `GET /tree` and `GET /tree/blobs/:hash`. */
async function readHttpTreeFile(
  org: Org,
  base: string,
  path: string,
  session: string
): Promise<string | undefined> {
  /** Tree listing response. */
  const treeRes = await org.h.request('GET', `${base}/tree`, undefined, { session })
  expect(treeRes.status).toBe(200)
  /** Listed file entries. */
  const files = treeRes.body.files as readonly { readonly path: string; readonly hash: string }[]
  /** Matching file entry. */
  let hash: string | undefined
  for (const file of files) {
    if (file.path === path) {
      hash = file.hash
      break
    }
  }
  if (hash === undefined) return undefined
  /** Blob content response. */
  const blobRes = await org.h.request(
    'GET',
    `${base}/tree/blobs/${encodeURIComponent(hash)}`,
    undefined,
    { session }
  )
  expect(blobRes.status).toBe(200)
  return blobRes.text
}

describe('tenant and workspace material libraries', () => {
  it('enforces tenant-level push rights, workspace visibility isolation, latest lockfile updates with history, and copy preservation', async () => {
    /** Tenant fixture with owner and workspaces `shop` & `ops`. */
    const org = await openOrg()
    /** Non-admin member holding workspace write access on `shop` (no tenant admin role). */
    const wsWriter = await org.member('ws-writer@x.io', [
      { scope: { workspace: 'shop' }, access: 'write' }
    ])
    // Create an application project `ops-app` in workspace `ops`.
    await org.project('ops-app', 'ops')

    // Member lacking tenant-level permission cannot create a tenant library -> 403 AUTH_FORBIDDEN.
    const deniedCreate = await org.h.request(
      'POST',
      `/t/${org.tenant}/w/shop/libraries`,
      { id: 'acme-ui', title: 'Acme UI', scope: 'tenant' },
      { session: wsWriter.session }
    )
    expect(deniedCreate.status).toBe(403)
    expect(codeOf(deniedCreate)).toBe(PartCatalogErrorCode.authForbidden)

    // Tenant owner creates tenant library `acme-ui` (rev 1) and workspace library `shop-widgets` (rev 1).
    const tenantLibCreate = await org.h.request(
      'POST',
      `/t/${org.tenant}/w/shop/libraries`,
      { id: 'acme-ui', title: 'Acme UI', scope: 'tenant' },
      { session: org.owner.session }
    )
    expect(tenantLibCreate.status).toBe(200)

    const wsLibCreate = await org.h.request(
      'POST',
      `/t/${org.tenant}/w/shop/libraries`,
      { id: 'shop-widgets', title: 'Shop Widgets', scope: 'workspace' },
      { session: wsWriter.session }
    )
    expect(wsLibCreate.status).toBe(200)

    /** HTTP base paths for libraries and consuming projects. */
    const tenantLibBase = `/t/${org.tenant}/w/shop/p/acme-ui`
    const wsLibBase = `/t/${org.tenant}/w/shop/p/shop-widgets`
    const opsAppBase = `/t/${org.tenant}/w/ops/p/ops-app`
    const shopSiteBase = `/t/${org.tenant}/w/shop/p/site`

    // Owner pushes rev 1 to `acme-ui`; workspace writer pushes rev 1 to `shop-widgets`.
    const libPush1 = await org.h.request(
      'PUT',
      `${tenantLibBase}/tree`,
      {
        base: 0,
        changes: [
          {
            path: 'parts/kpi-card/index.tsx',
            content: 'export function KpiCard() { return "v1" }\n'
          }
        ]
      },
      { session: org.owner.session }
    )
    expect(libPush1.status).toBe(200)
    expect(libPush1.body.rev).toBe(1)

    const wsLibPush1 = await org.h.request(
      'PUT',
      `${wsLibBase}/tree`,
      {
        base: 0,
        changes: [
          {
            path: 'parts/shop-banner/index.tsx',
            content: 'export function ShopBanner() { return "shop-only" }\n'
          }
        ]
      },
      { session: wsWriter.session }
    )
    expect(wsLibPush1.status).toBe(200)
    expect(wsLibPush1.body.rev).toBe(1)

    // Non-admin member with workspace write grant is REJECTED when pushing to tenant library `acme-ui`.
    const deniedLibPush = await org.h.request(
      'PUT',
      `${tenantLibBase}/tree`,
      {
        base: 1,
        changes: [
          {
            path: 'parts/kpi-card/index.tsx',
            content: 'export function KpiCard() { return "unauthorized" }\n'
          }
        ]
      },
      { session: wsWriter.session }
    )
    expect(deniedLibPush.status).toBe(403)
    expect(codeOf(deniedLibPush)).toBe(PartCatalogErrorCode.authForbidden)

    // Seed `ops-app` referencing tenant library `acme-ui` with `ref: "latest"`, initially locked at rev 1.
    /** Initial `part.config.ts` referencing `acme-ui`. */
    const initialConfig = 'export default { libraries: { "acme-ui": "latest" } } as const\n'
    /** Initial `part.libs.lock.json` pinned at rev 1. */
    const initialLock = JSON.stringify(
      { version: 1, libraries: { 'acme-ui': { ref: 'latest', rev: 1 } } },
      null,
      2
    )
    const appPush = await org.h.request(
      'PUT',
      `${opsAppBase}/tree`,
      {
        base: 0,
        changes: [
          { path: 'part.config.ts', content: initialConfig },
          { path: 'part.libs.lock.json', content: initialLock }
        ]
      },
      { session: org.owner.session }
    )
    expect(appPush.status).toBe(200)

    // Workspace library `shop-widgets` is invisible to `ops/ops-app` (404 SCOPE_NOT_FOUND), even for owner.
    const crossWsRead = await org.h.request('GET', `${opsAppBase}/libs/shop-widgets`, undefined, {
      session: org.owner.session
    })
    expect(crossWsRead.status).toBe(404)
    expect(codeOf(crossWsRead)).toBe(PartCatalogErrorCode.scopeNotFound)

    // Same workspace `shop/site` can read `shop-widgets`, and `ops/ops-app` can read tenant library `acme-ui`.
    const sameWsRead = await org.h.request('GET', `${shopSiteBase}/libs/shop-widgets`, undefined, {
      session: org.owner.session
    })
    expect(sameWsRead.status).toBe(200)
    expect(sameWsRead.body.scope).toBe('workspace')
    expect(sameWsRead.body.rev).toBe(1)

    const tenantLibFromOps = await org.h.request('GET', `${opsAppBase}/libs/acme-ui`, undefined, {
      session: org.owner.session
    })
    expect(tenantLibFromOps.status).toBe(200)
    expect(tenantLibFromOps.body.scope).toBe('tenant')
    expect(tenantLibFromOps.body.rev).toBe(1)

    // Tenant owner commits a new part revision (rev 2) to `acme-ui`.
    const libPush2 = await org.h.request(
      'PUT',
      `${tenantLibBase}/tree`,
      {
        base: 1,
        changes: [
          {
            path: 'parts/kpi-card/index.tsx',
            content: 'export function KpiCard() { return "v2" }\n'
          }
        ]
      },
      { session: org.owner.session }
    )
    expect(libPush2.status).toBe(200)
    expect(libPush2.body.rev).toBe(2)

    // Before `update-libs`, `ops-app` still keeps `acme-ui` pinned at rev 1.
    const lockBeforeUpdate = JSON.parse(
      (await readHttpTreeFile(org, opsAppBase, 'part.libs.lock.json', org.owner.session)) as string
    ) as { readonly libraries: Record<string, { readonly ref?: string; readonly rev: number }> }
    expect(lockBeforeUpdate.libraries['acme-ui']?.rev).toBe(1)

    // After `update-libs`, lockfile advances to rev 2 and records a history entry on `ops-app`.
    /** Project coordinates of `ops-app`. */
    const opsAppRef: IProjectRef = { tenant: org.tenant, workspace: 'ops', project: 'ops-app' }
    /** Library service executing lockfile resolution against visible libraries. */
    const libraries = new LibraryService(org.h.store)
    /** Lockfile update outcome. */
    const updateRes = await libraries.updateProjectLockfile(
      opsAppRef,
      org.owner.id,
      '2026-11-26T04:00:00.000Z'
    )
    expect(updateRes.updated).toEqual(['acme-ui'])
    expect(updateRes.push?.rev).toBe(2)

    /** Updated lockfile read back from `ops-app`. */
    const lockAfterUpdateText = (await readHttpTreeFile(
      org,
      opsAppBase,
      'part.libs.lock.json',
      org.owner.session
    )) as string
    const lockAfterUpdate = JSON.parse(lockAfterUpdateText) as {
      readonly libraries: Record<string, { readonly ref?: string; readonly rev: number }>
    }
    expect(lockAfterUpdate.libraries['acme-ui']?.rev).toBe(2)

    /** Project revision history recording the library lockfile update. */
    const tree = new ProjectTreeStore()
    const revisions = await tree.listRevisions(org.h.store.kv, prefixOf(opsAppRef))
    expect(revisions).toHaveLength(2)
    expect(revisions[1]?.reason).toBe('libs.update:acme-ui')
    expect(revisions[1]?.changed).toEqual(['part.libs.lock.json'])

    // Copying `ops-app` preserves both `part.config.ts` library refs and `part.libs.lock.json`.
    const copied = await org.h.request(
      'POST',
      `${opsAppBase}/copy`,
      { name: 'ops-app-copy', title: 'Ops App Copy', workspace: 'ops' },
      { session: org.owner.session }
    )
    expect(copied.status).toBe(200)

    /** Copied project base path. */
    const copyBase = `/t/${org.tenant}/w/ops/p/ops-app-copy`
    expect(await readHttpTreeFile(org, copyBase, 'part.config.ts', org.owner.session)).toBe(
      initialConfig
    )
    expect(await readHttpTreeFile(org, copyBase, 'part.libs.lock.json', org.owner.session)).toBe(
      lockAfterUpdateText
    )
  })
})
