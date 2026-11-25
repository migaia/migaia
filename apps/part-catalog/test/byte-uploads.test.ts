import { hashBytes } from '@migaia/part-contract'
import { afterEach, describe, expect, it } from 'vitest'
import { StoreKey } from '../src/text.ts'
import { codeOf, injectFailure, key, Org } from './org.ts'

/** Fixtures to close after each test. */
const open: Org[] = []

afterEach(async () => {
  for (const org of open.splice(0)) await org.close()
})

/** Opens an Org fixture and registers it for cleanup. */
async function openOrg(): Promise<Org> {
  /** Opened fixture. */
  const org = await Org.open()
  open.push(org)
  return org
}

/** Creates a valid minimal PNG payload with unique bytes per seed. */
function makePng(seed: number): Uint8Array {
  /** PNG buffer. */
  const bytes = new Uint8Array(40)
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52])
  new DataView(bytes.buffer).setUint32(16, 16)
  new DataView(bytes.buffer).setUint32(20, 16)
  bytes[39] = seed
  return bytes
}

/** Uploads an asset to `project` and returns its hash and HTTP answer. */
async function uploadAsset(
  org: Org,
  bytes: Uint8Array,
  name = 'img.png',
  project = 'site'
): Promise<{ readonly hash: string; readonly answer: Awaited<ReturnType<Org['h']['request']>> }> {
  /** Content hash. */
  const hash = await hashBytes(bytes)
  /** Upload response. */
  const answer = await org.h.request(
    'PUT',
    `/t/${org.tenant}/w/shop/p/${project}/assets/${hash}`,
    bytes,
    {
      session: org.owner.session,
      headers: { 'content-type': 'image/png', 'x-asset-name': encodeURIComponent(name) }
    }
  )
  return { hash, answer }
}

/** Builds snapshot bytes with optional extra descriptors and blueprints. */
function buildSnapshotBytes(
  project: string,
  blueprints: readonly Record<string, unknown>[],
  descriptors: readonly Record<string, unknown>[] = [{ kind: 'part', id: 'ui.box@1' }],
  tag = 'v1'
): Uint8Array {
  return new TextEncoder().encode(
    JSON.stringify({
      lock: {
        format: 1,
        project,
        tag,
        blueprints: blueprints.map((bp) => ({
          id: bp.id,
          version: 1,
          hash: 'sha256-' + 'A'.repeat(43)
        })),
        definitions: descriptors.map((d) => d.id),
        modules: []
      },
      blueprints,
      descriptors
    })
  )
}

describe('project byte uploads, asset names and snapshot ingestion', () => {
  it('rejects project byte PUT uploads on archived projects with PROJECT_ARCHIVED', async () => {
    /** Fixture with archived project. */
    const org = await openOrg()
    await org.ok('org.archiveProject', { project: 'site' })

    const manifestBytes = new TextEncoder().encode(
      JSON.stringify({
        format: 1,
        manifest: { format: 1, build: 't', definitions: [], renderers: [] },
        descriptors: []
      })
    )
    const manifestHash = await hashBytes(manifestBytes)
    const manifestPut = await org.h.request(
      'PUT',
      `/t/${org.tenant}/w/shop/p/site/manifests/${manifestHash}`,
      manifestBytes,
      { session: org.owner.session }
    )
    expect(manifestPut.status).toBe(409)
    expect(codeOf(manifestPut)).toBe('PROJECT_ARCHIVED')

    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4])
    const assetHash = await hashBytes(pngBytes)
    const assetPut = await org.h.request(
      'PUT',
      `/t/${org.tenant}/w/shop/p/site/assets/${assetHash}`,
      pngBytes,
      {
        session: org.owner.session,
        headers: { 'content-type': 'image/png', 'x-asset-name': 'logo.png' }
      }
    )
    expect(assetPut.status).toBe(409)
    expect(codeOf(assetPut)).toBe('PROJECT_ARCHIVED')
  })

  it('rejects control chars, path separators, whitespace-only asset names, and purged project uploads', async () => {
    /** Fixture for asset and byte uploads. */
    const org = await openOrg()
    for (const badName of ['   ', 'a\nb.png', 'a\x00b.png', 'dir/a.png', 'dir\\a.png']) {
      const res = await uploadAsset(org, makePng(2), badName)
      expect(res.answer.status, `name=${JSON.stringify(badName)}`).toBe(400)
      expect(codeOf(res.answer)).toBe('REQUEST_INVALID')
    }

    // Simulate a project record purged between permission check and queued transaction write.
    const recordKey = StoreKey.p.record(StoreKey.projectScope(org.tenant, 'shop', 'site'))
    await org.h.store.kv.remove(recordKey)

    const assetAfterPurge = await uploadAsset(org, makePng(3), 'ok.png', 'site')
    expect(assetAfterPurge.answer.status).toBe(404)
    expect(codeOf(assetAfterPurge.answer)).toBe('SCOPE_NOT_FOUND')
    expect(
      await org.h.store.kv.bytes(StoreKey.org.assetBlob(org.tenant, assetAfterPurge.hash))
    ).toBeNull()

    const modBytes = new TextEncoder().encode('export default 42\n')
    const modFile = `${(await hashBytes(modBytes)).slice('sha256-'.length)}.js`
    const modAfterPurge = await org.h.request(
      'PUT',
      `/t/${org.tenant}/w/shop/p/site/m/${modFile}`,
      modBytes,
      { session: org.owner.session }
    )
    expect(modAfterPurge.status).toBe(404)
    expect(codeOf(modAfterPurge)).toBe('SCOPE_NOT_FOUND')
  })

  it('preserves original upload failure on audit error, applies ruleSeverity and tracks uploaded snapshot asset refs', async () => {
    /** Fixture with ruleSeverity override and uploaded snapshot referencing a tenant asset. */
    const org = await openOrg()
    const uploaded = await uploadAsset(org, makePng(9))

    // Audit failure during rejected upload must not mask SNAPSHOT_MISMATCH.
    const restore = injectFailure(org, (k) => k.includes('/audit/'), new Error('audit down'))
    try {
      const badMod = await org.h.request(
        'PUT',
        `/t/${org.tenant}/w/shop/p/site/m/wronghash.js`,
        new TextEncoder().encode('export default 1'),
        { session: org.owner.session }
      )
      expect(badMod.status).toBe(422)
      expect(codeOf(badMod)).toBe('SNAPSHOT_MISMATCH')
    } finally {
      restore()
    }

    // Snapshot triggering adjustable aria.idref-exists + referencing uploaded asset.
    const snapBytes = buildSnapshotBytes('site', [
      {
        id: 'home',
        version: 1,
        root: {
          tag: 'ui.box@1',
          facets: {
            aria: { labelledby: 'missing-id' },
            props: { src: `asset:${uploaded.hash}` }
          }
        }
      }
    ])
    const snapHash = await hashBytes(snapBytes)

    // With aria.idref-exists = 'error', upload is rejected.
    await org.ok('org.setRuleSeverity', { rule: 'aria.idref-exists', severity: 'error' })
    const rejected = await org.h.request(
      'PUT',
      `/t/${org.tenant}/w/shop/p/site/snapshots/${snapHash}`,
      snapBytes,
      { session: org.owner.session }
    )
    expect(rejected.status).toBe(422)
    expect(codeOf(rejected)).toBe('SNAPSHOT_REJECTED')

    // With aria.idref-exists = 'off', upload succeeds and records assetSnapRef + snapshotMeta.assets.
    await org.ok('org.setRuleSeverity', { rule: 'aria.idref-exists', severity: 'off' })
    const accepted = await org.h.request(
      'PUT',
      `/t/${org.tenant}/w/shop/p/site/snapshots/${snapHash}`,
      snapBytes,
      { session: org.owner.session }
    )
    expect(accepted.status, accepted.text).toBe(200)
    const meta = await org.h.store.kv.json<{ assets?: string[] }>(
      StoreKey.p.snapshotMeta(StoreKey.projectScope(org.tenant, 'shop', 'site'), snapHash)
    )
    expect(meta?.assets).toEqual([uploaded.hash])
    expect(
      await org.h.store.kv.json<number>(StoreKey.org.assetSnapRef(org.tenant, uploaded.hash))
    ).toBe(1)
  })

  it('rejects invalid asset names in asset.describe with COMMAND_INPUT_INVALID', async () => {
    /** Fixture with one uploaded PNG asset. */
    const org = await openOrg()
    /** Uploaded asset reference. */
    const uploaded = await uploadAsset(org, makePng(12), 'ok.png')
    expect(uploaded.answer.status).toBe(200)

    for (const badName of ['   ', 'a\nb.png', 'a\x00b.png', 'dir/a.png', 'dir\\a.png']) {
      /** Describe call attempting to rename to an invalid asset name. */
      const rejected = await org.cmd('asset.describe', {
        idempotencyKey: key(),
        project: 'site',
        id: uploaded.hash,
        expectedVersion: 1,
        name: badName
      })
      expect(rejected.status, `name=${JSON.stringify(badName)}`).toBe(422)
      expect(codeOf(rejected)).toBe('COMMAND_INPUT_INVALID')
      expect(rejected.body.issues[0]?.path).toBe('name')
    }

    /** Valid rename still succeeds and increments version. */
    const renamed = await org.ok('asset.describe', {
      project: 'site',
      id: uploaded.hash,
      expectedVersion: 1,
      name: 'renamed.png'
    })
    expect(renamed.asset.name).toBe('renamed.png')
  })
})
