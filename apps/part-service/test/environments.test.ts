/**
 * Acceptance tests for environment delivery pointers, zero-rebuild promotion, rollback to previous
 * build, `ENV_NO_PREVIOUS_BUILD` enforcement, and public-read artifact access.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { DeliveryBuildService } from '../src/build/index.ts'
import { PartCatalogErrorCode } from '../src/error-code.ts'
import type { IProjectRef } from '../src/project-core.ts'
import { codeOf, Org } from './org.ts'

/** Open fixtures closed after each test. */
const openFixtures: Org[] = []

afterEach(async () => {
  for (const org of openFixtures.splice(0)) await org.close()
})

/** Opens an isolated tenant fixture and registers teardown. */
async function openOrg(): Promise<Org> {
  /** Fresh catalog fixture with `shop`/`ops` workspaces and project `site`. */
  const org = await Org.open()
  openFixtures.push(org)
  return org
}

/** Decodes one compiled file from a `part-library-v1` JSON artifact payload. */
function decodeLibraryArtifactFile(rawJson: string, filePath: string): string {
  const manifest = JSON.parse(rawJson) as {
    readonly kind: string
    readonly files: readonly { readonly path: string; readonly bytesBase64: string }[]
  }
  expect(manifest.kind).toBe('part-library-v1')
  const entry = manifest.files.find((f) => f.path === filePath)
  expect(entry).toBeDefined()
  return Buffer.from(entry!.bytesBase64, 'base64').toString('utf8')
}

describe('environment promotion, rollback, and public-read artifact delivery', () => {
  it('promotes the exact same artifact hash to prod without rebuilding, rolls back, and rejects rollback with no prior build', async () => {
    /** Tenant fixture with owner and reader member. */
    const org = await openOrg()
    /** Reader member with read-only project grant. */
    const reader = await org.member('viewer@x.io', [
      { scope: { workspace: 'shop', project: 'site' }, access: 'read' }
    ])
    /** Project coordinates and HTTP base path. */
    const ref: IProjectRef = { tenant: org.tenant, workspace: 'shop', project: 'site' }
    const base = `/t/${org.tenant}/w/shop/p/site`

    // Seed rev 1 source files and trigger build 1.
    const push1 = await org.h.request(
      'PUT',
      `${base}/tree`,
      {
        base: 0,
        changes: [{ path: 'parts/app.ts', content: 'export const release = "v1"\n' }]
      },
      { session: org.owner.session }
    )
    expect(push1.status).toBe(200)

    const b1Res = await org.h.request('POST', `${base}/builds`, {}, { session: org.owner.session })
    expect(b1Res.status).toBe(200)
    /** First succeeded build record. */
    const b1 = b1Res.body.build as {
      readonly id: string
      readonly status: string
      readonly artifactHash: string
    }
    expect(b1.status).toBe('succeeded')
    expect(b1.artifactHash).toMatch(/^[0-9a-f]{64}$/)

    // Rollback on an unpublished environment (`staging`) fails with 409 ENV_NO_PREVIOUS_BUILD.
    const stagingRollback = await org.h.request('POST', `${base}/env/staging/rollback`, undefined, {
      session: org.owner.session
    })
    expect(stagingRollback.status).toBe(409)
    expect(codeOf(stagingRollback)).toBe(PartCatalogErrorCode.envNoPreviousBuild)

    // Publish b1 to `dev`, then verify rollback with no prior build returns 409 ENV_NO_PREVIOUS_BUILD.
    const pubDev1 = await org.h.request(
      'POST',
      `${base}/env/dev/publish`,
      { buildId: b1.id },
      { session: org.owner.session }
    )
    expect(pubDev1.status).toBe(200)
    expect(pubDev1.body.artifactHash).toBe(b1.artifactHash)

    const devNoPrev = await org.h.request('POST', `${base}/env/dev/rollback`, undefined, {
      session: org.owner.session
    })
    expect(devNoPrev.status).toBe(409)
    expect(codeOf(devNoPrev)).toBe(PartCatalogErrorCode.envNoPreviousBuild)

    /** Recorded build count before promotion (must not change on promote). */
    const buildsBeforePromote = (
      (await org.h.request('GET', `${base}/builds`, undefined, { session: reader.session })).body
        .builds as readonly unknown[]
    ).length
    expect(buildsBeforePromote).toBe(1)

    // Promote `dev` -> `prod`: `prod` points to b1's exact artifactHash with ZERO rebuilds.
    const promote1 = await org.h.request(
      'POST',
      `${base}/env/prod/promote`,
      { from: 'dev' },
      { session: org.owner.session }
    )
    expect(promote1.status).toBe(200)
    expect(promote1.body.buildId).toBe(b1.id)
    expect(promote1.body.artifactHash).toBe(b1.artifactHash)

    /** Build listing immediately after promote proves no new build was enqueued. */
    const buildsAfterPromote = await org.h.request('GET', `${base}/builds`, undefined, {
      session: reader.session
    })
    expect(buildsAfterPromote.status).toBe(200)
    expect((buildsAfterPromote.body.builds as readonly unknown[]).length).toBe(buildsBeforePromote)

    // Push rev 2, trigger build 2, publish to `dev`, promote to `prod`.
    const push2 = await org.h.request(
      'PUT',
      `${base}/tree`,
      {
        base: 1,
        changes: [{ path: 'parts/app.ts', content: 'export const release = "v2"\n' }]
      },
      { session: org.owner.session }
    )
    expect(push2.status).toBe(200)

    const b2Res = await org.h.request('POST', `${base}/builds`, {}, { session: org.owner.session })
    expect(b2Res.status).toBe(200)
    /** Second succeeded build record with distinct artifact hash. */
    const b2 = b2Res.body.build as { readonly id: string; readonly artifactHash: string }
    expect(b2.artifactHash).not.toBe(b1.artifactHash)

    const pubDev2 = await org.h.request(
      'POST',
      `${base}/env/dev/publish`,
      { buildId: b2.id },
      { session: org.owner.session }
    )
    expect(pubDev2.status).toBe(200)

    const promote2 = await org.h.request(
      'POST',
      `${base}/env/prod/promote`,
      { from: 'dev' },
      { session: org.owner.session }
    )
    expect(promote2.status).toBe(200)
    expect(promote2.body.buildId).toBe(b2.id)
    expect(promote2.body.artifactHash).toBe(b2.artifactHash)

    // Total builds is still 2 after two promotions.
    const buildsAfterPromote2 = await org.h.request('GET', `${base}/builds`, undefined, {
      session: reader.session
    })
    expect((buildsAfterPromote2.body.builds as readonly unknown[]).length).toBe(2)

    // Roll back `prod`: restores b1's exact buildId and artifactHash.
    const prodRollback = await org.h.request('POST', `${base}/env/prod/rollback`, undefined, {
      session: org.owner.session
    })
    expect(prodRollback.status).toBe(200)
    expect(prodRollback.body.buildId).toBe(b1.id)
    expect(prodRollback.body.artifactHash).toBe(b1.artifactHash)

    // Public-read enforcement on `GET .../env/prod/artifact`.
    const anonPrivate = await org.h.request('GET', `${base}/env/prod/artifact`, undefined, {
      origin: null
    })
    expect(anonPrivate.status).toBe(401)
    expect(codeOf(anonPrivate)).toBe(PartCatalogErrorCode.authRequired)

    const authedPrivate = await org.h.request('GET', `${base}/env/prod/artifact`, undefined, {
      session: reader.session
    })
    expect(authedPrivate.status).toBe(200)
    expect(authedPrivate.headers.get('etag')).toBe(`"${b1.artifactHash}"`)
    expect(decodeLibraryArtifactFile(authedPrivate.text, 'dist/parts/app.js')).toContain(
      'release = "v1"'
    )

    /** Delivery service enabling public read on `prod`. */
    const delivery = new DeliveryBuildService(org.h.store)
    await delivery.setPublicRead(ref, 'prod', true)

    const anonPublic = await org.h.request('GET', `${base}/env/prod/artifact`, undefined, {
      origin: null
    })
    expect(anonPublic.status).toBe(200)
    expect(anonPublic.headers.get('etag')).toBe(`"${b1.artifactHash}"`)
    expect(decodeLibraryArtifactFile(anonPublic.text, 'dist/parts/app.js')).toContain(
      'release = "v1"'
    )
  })
})
