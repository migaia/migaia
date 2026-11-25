import { hashBytes } from '@migaia/part-contract'
import { afterEach, describe, expect, it } from 'vitest'
import { purgeProject } from '../src/purge.ts'
import { PASSWORD } from './identity/harness.ts'
import { blueprintArtifact, codeOf, key, NOTE, Org } from './org.ts'

/** Fixtures to close. */
const open: Org[] = []

afterEach(async () => {
  for (const org of open.splice(0)) await org.close()
})

/** A PNG head of `width × height` with `seed` making the bytes unique. */
function png(width: number, height: number, seed = 0): Uint8Array {
  /** Bytes. */
  const bytes = new Uint8Array(40)
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52])
  new DataView(bytes.buffer).setUint32(16, width)
  new DataView(bytes.buffer).setUint32(20, height)
  bytes[39] = seed
  return bytes
}

/** Uploads bytes as an asset of `project`. */
async function upload(
  org: Org,
  bytes: Uint8Array,
  options: { project?: string; name?: string; type?: string; who?: string } = {}
) {
  const hash = await hashBytes(bytes)
  const answer = await org.h.request(
    'PUT',
    `/t/${org.tenant}/w/shop/p/${options.project ?? 'site'}/assets/${hash}`,
    bytes,
    {
      session: options.who ?? org.owner.session,
      headers: {
        'content-type': options.type ?? 'image/png',
        'x-asset-name': encodeURIComponent(options.name ?? 'logo.png')
      }
    }
  )
  return { hash, answer }
}

/** A blueprint whose root props reference assets. */
function withAssets(id: string, base: string | null, hashes: readonly string[]) {
  return blueprintArtifact(id, base, {
    tag: 'ui.box@1',
    facets: {
      props: Object.fromEntries(hashes.map((hash, index) => [`src${index}`, `asset:${hash}`]))
    }
  })
}

/** Fixture with a manifest. */
async function fixture() {
  const org = await Org.open()
  open.push(org)
  await org.manifest()
  return org
}

describe('assets', () => {
  it('uploads, sniffs, limits, describes and lists project-scope assets', async () => {
    const org = await fixture()
    await org.project('other')
    const first = await upload(org, png(64, 32))
    expect(first.answer.status).toBe(200)
    expect(first.answer.body.asset).toMatchObject({
      id: first.hash,
      type: 'image/png',
      width: 64,
      height: 32,
      version: 1
    })
    expect((await upload(org, png(64, 32))).answer.body.asset).toEqual(first.answer.body.asset)
    const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>')
    expect(codeOf((await upload(org, svg, { type: 'image/svg+xml' })).answer)).toBe(
      'ASSET_TYPE_UNSUPPORTED'
    )
    expect(
      codeOf((await upload(org, new TextEncoder().encode('hello'), { name: 'x.png' })).answer)
    ).toBe('ASSET_TYPE_UNSUPPORTED')
    const big = new Uint8Array(20 * 1024 * 1024 + 1)
    big.set(png(1, 1))
    const tooBig = (await upload(org, big)).answer
    expect(codeOf(tooBig)).toBe('ASSET_TOO_LARGE')
    expect(tooBig.body.limit).toBe(20971520)
    const mismatch = await org.h.request(
      'PUT',
      `/t/${org.tenant}/w/shop/p/site/assets/sha256-${'A'.repeat(43)}`,
      png(2, 2),
      {
        session: org.owner.session,
        headers: { 'content-type': 'image/png', 'x-asset-name': 'a.png' }
      }
    )
    expect(codeOf(mismatch)).toBe('SNAPSHOT_MISMATCH')
    expect((await upload(org, png(3, 3), { name: 'n'.repeat(201) })).answer.status).toBe(400)
    const reader = await org.member('r@x.io', [{ scope: { workspace: 'shop' }, access: 'read' }])
    expect(codeOf((await upload(org, png(4, 4), { who: reader.session })).answer)).toBe(
      'AUTH_FORBIDDEN'
    )
    const described = await org.ok('asset.describe', {
      project: 'site',
      id: first.hash,
      expectedVersion: 1,
      name: 'Logo',
      note: 'brand'
    })
    expect(described.asset).toMatchObject({ name: 'Logo', note: 'brand', version: 2 })
    expect(described.asset).not.toHaveProperty('filename')
    expect(
      codeOf(
        await org.cmd('asset.describe', {
          idempotencyKey: key(),
          project: 'site',
          id: first.hash,
          expectedVersion: 1,
          name: 'x'
        })
      )
    ).toBe('VERSION_CONFLICT')
    expect(
      codeOf(
        await org.cmd('asset.describe', {
          idempotencyKey: key(),
          project: 'site',
          id: first.hash,
          expectedVersion: 2,
          name: 'n'.repeat(201)
        })
      )
    ).toBe('COMMAND_INPUT_INVALID')
    const elsewhere = await upload(org, png(9, 9), { project: 'other' })
    await upload(org, png(64, 32), { project: 'other' })
    expect(
      (await org.read('asset.list', { project: 'site' })).items.map(
        (item: { id: string }) => item.id
      )
    ).toEqual([first.hash])
    expect(await org.keys('asset-blob/')).toHaveLength(0)
    expect(codeOf(await org.cmd('asset.get', { project: 'site', id: elsewhere.hash }))).toBe(
      'ASSET_NOT_FOUND'
    )
    const read = await org.h.request(
      'GET',
      `/t/${org.tenant}/w/shop/p/site/assets/${first.hash}`,
      undefined,
      {
        session: reader.session
      }
    )
    expect(read.status).toBe(200)
    expect(read.headers.get('cache-control')).toBe('private, no-store')
  })

  it('tracks usages, publishes public addresses, deletes with force and replaces references', async () => {
    const org = await fixture()
    const x = (await upload(org, png(10, 10, 1))).hash
    const w = (await upload(org, png(11, 11, 2))).hash
    await org.save('site', [withAssets('home', null, [x, x])])
    await org.save('site', [withAssets('cart', null, [w])])
    const published = await org.ok('release.publish', {
      project: 'site',
      env: 'dev',
      note: NOTE,
      from: undefined
    })
    const snapshot = await org.h.request(
      'GET',
      `/t/${org.tenant}/w/shop/p/site/env/dev/snapshot`,
      undefined,
      {
        session: org.owner.session
      }
    )
    expect(snapshot.text).not.toContain('asset:')
    expect(snapshot.text).toContain(`http://catalog.test/public/t/${org.tenant}/a/${x}`)
    expect(published.release.snapshot).toBeDefined()
    const usages = await org.read('asset.usages', { project: 'site', id: x })
    expect(usages.items.map((item: { layer: string }) => item.layer).sort()).toEqual([
      'dev',
      'dev',
      'draft',
      'draft'
    ])
    expect(await org.ok('asset.delete', { project: 'site', id: x })).toEqual({
      deleted: false,
      usages: 4,
      retained: false
    })
    const pub = await org.h.request('GET', `/public/t/${org.tenant}/a/${x}`, undefined, {
      origin: null
    })
    expect(pub.status).toBe(200)
    expect(pub.headers.get('cache-control')).toContain('immutable')
    const x2 = (await upload(org, png(12, 12, 3))).hash
    const draft = await org.draft('site')
    const replaced = await org.ok('asset.replace', {
      project: 'site',
      from: x,
      to: x2,
      expectedVersion: draft.version,
      note: { title: 'swap' }
    })
    expect(replaced.changed).toHaveLength(2)
    expect(replaced.checkpoint).toMatch(/^checkpoint:/)
    const none = await org.ok('asset.replace', {
      project: 'site',
      from: x,
      to: x2,
      expectedVersion: replaced.draftVersion,
      note: { title: 'again' }
    })
    expect(none.changed).toEqual([])
    expect(
      codeOf(
        await org.cmd('asset.replace', {
          idempotencyKey: key(),
          project: 'site',
          from: x,
          to: x,
          expectedVersion: replaced.draftVersion,
          note: { title: 't' }
        })
      )
    ).toBe('COMMAND_INPUT_INVALID')
    const deleted = await org.ok('asset.delete', { project: 'site', id: x, force: true })
    expect(deleted).toMatchObject({ deleted: true, retained: true })
    expect(
      (await org.h.request('GET', `/public/t/${org.tenant}/a/${x}`, undefined, { origin: null }))
        .status
    ).toBe(200)
    expect(
      codeOf(
        await org.h.request('GET', `/t/${org.tenant}/w/shop/p/site/assets/${x}`, undefined, {
          session: org.owner.session
        })
      )
    ).toBe('ASSET_NOT_FOUND')
    expect(
      codeOf(
        await org.h.request('GET', `/public/t/${org.tenant}/a/${x2}`, undefined, { origin: null })
      )
    ).toBe('ASSET_NOT_FOUND')
  })

  it('refuses publishing deleted assets and purges projects after 30 days', async () => {
    const org = await fixture()
    const z = (await upload(org, png(5, 5, 9))).hash
    await org.save('site', [withAssets('home', null, [z])])
    await org.ok('asset.delete', { project: 'site', id: z, force: true })
    const rejected = await org.cmd('release.publish', {
      idempotencyKey: key(),
      project: 'site',
      env: 'dev',
      note: NOTE
    })
    expect(codeOf(rejected)).toBe('PUBLISH_REJECTED')
    expect(rejected.body.missingAssets).toHaveLength(1)
    await org.project('old')
    await org.manifest('old')
    const y = (await upload(org, png(6, 6, 7), { project: 'old' })).hash
    await org.ok('draft.save', {
      project: 'old',
      expectedVersion: 0,
      artifacts: [withAssets('home', null, [y])]
    })
    await org.ok('release.publish', { project: 'old', env: 'dev', note: NOTE })
    await org.ok('org.deleteProject', { project: 'old', confirm: 'old' })
    await org.project('race')
    await org.ok('org.deleteProject', { project: 'race', confirm: 'race' })
    org.h.advance(30 * 86400000 + 1000)
    const login = await org.h.call('auth.login', { email: 'o@x.io', password: PASSWORD })
    const session = login.headers.get('part-session-set') as string
    await org.ok('org.restoreProject', { project: 'race' }, session)
    expect(await org.h.service.purge.run()).toBe(1)
    expect(await org.keys('w/shop/p/old/')).toEqual([])
    expect(await org.h.store.kv.scan('purge/')).toEqual([])
    expect(await org.h.store.kv.bytes(`t/${org.tenant}/asset-blob/${y}`)).toBeNull()
    expect(await org.h.store.kv.json(`t/${org.tenant}/w/shop/projects/old`)).toBeUndefined()
    expect((await org.cmd('draft.get', { project: 'race' }, session)).status).toBe(200)
    const purgeAudit = (
      await org.h.store.kv.scan<{ action: string }>(`t/${org.tenant}/audit/`)
    ).filter((entry) => entry.value.action === 'purge')
    expect(purgeAudit).toHaveLength(1)
    await org.h.store.transaction((tx) => purgeProject(tx, org.tenant, 'shop', 'old'))
    expect(await org.keys('w/shop/p/old/')).toEqual([])
  })
})
