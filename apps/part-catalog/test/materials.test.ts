import { afterEach, describe, expect, it } from 'vitest'
import { blueprintArtifact, codeOf, key, NOTE, Org } from './org.ts'

/** Fixtures to close. */
const open: Org[] = []

afterEach(async () => {
  for (const org of open.splice(0)) await org.close()
})

/** A fragment descriptor whose body is one `tag` node. */
function fragment(id: string, tag = 'ui.box@1', extra: Record<string, unknown> = {}) {
  return { kind: 'fragment', id, fragment: { node: { tag } }, ...extra }
}

/** Fixture with a manifest on `site`. */
async function fixture() {
  const org = await Org.open()
  open.push(org)
  await org.manifest()
  return org
}

/** Creates a material in a scope and returns the output. */
function create(
  org: Org,
  scope: { level: string; id: string },
  descriptor: Record<string, unknown>,
  workspace = 'shop'
) {
  return org.cmd(
    'material.create',
    { idempotencyKey: key(), scope, note: NOTE, descriptor },
    org.owner.session,
    workspace
  )
}

describe('materials, revisions and locks', () => {
  it('creates scoped materials, revises, activates, deprecates and lists the visible union', async () => {
    const org = await fixture()
    const shop = { level: 'workspace', id: 'shop' }
    const created = await create(org, shop, fragment('w-shop.hero@1'))
    expect(created.status).toBe(200)
    expect(created.body.output.revision).toMatchObject({ lifecycle: 'draft', origin: 'revise' })
    expect(codeOf(await create(org, shop, fragment('p-x.hero@1')))).toBe('MATERIAL_ID_INVALID')
    const again = await create(org, shop, fragment('w-shop.hero@1'))
    expect(codeOf(again)).toBe('MATERIAL_EXISTS')
    expect(again.body.material).toMatchObject({ id: 'w-shop.hero@1' })
    const first = created.body.output.revision.revision
    const same = await org.ok('material.revise', {
      id: 'w-shop.hero@1',
      expectedVersion: 1,
      note: NOTE,
      descriptor: fragment('w-shop.hero@1')
    })
    expect(same.revision.revision).toBe(first)
    const second = await org.ok('material.revise', {
      id: 'w-shop.hero@1',
      expectedVersion: 2,
      note: NOTE,
      descriptor: fragment('w-shop.hero@1', 'ui.text@1')
    })
    expect(second.revision.revision).not.toBe(first)
    const activated = await org.ok('material.activate', {
      id: 'w-shop.hero@1',
      expectedVersion: 3,
      revision: first,
      note: NOTE
    })
    expect(activated.material.active).toBe(first)
    const deprecated = await org.ok('material.deprecate', {
      id: 'w-shop.hero@1',
      expectedVersion: 4,
      replacedBy: 'w-shop.hero@2',
      note: NOTE
    })
    expect(deprecated.revision.descriptor).toMatchObject({
      status: 'deprecated',
      replacedBy: 'w-shop.hero@2'
    })
    expect(deprecated.revision).not.toHaveProperty('status')
    await create(org, { level: 'tenant', id: org.tenant }, fragment(`t-${org.tenant}.card@1`))
    await create(org, { level: 'project', id: 'site' }, fragment('p-site.local@1'))
    await create(org, { level: 'workspace', id: 'ops' }, fragment('w-ops.other@1'), 'ops')
    const listed = await org.read('material.list', { project: 'site', limit: 200 })
    const ids = listed.items.map((item: { id: string }) => item.id)
    expect(ids).toEqual(
      expect.arrayContaining([
        'ui.box@1',
        `t-${org.tenant}.card@1`,
        'w-shop.hero@1',
        'p-site.local@1'
      ])
    )
    expect(ids).not.toContain('w-ops.other@1')
    const proposed = await org.ok('material.proposeNative', {
      kind: 'part',
      id: 'ui.native@1',
      descriptor: { kind: 'part', id: 'ui.native@1' },
      note: NOTE
    })
    expect(proposed.files.length).toBeGreaterThan(0)
    expect((await org.read('material.list', { project: 'site', limit: 200 })).items).toHaveLength(
      ids.length
    )
  })

  it('locks referenced materials, pins explicitly and refuses hidden draft revisions', async () => {
    const org = await fixture()
    const made = await create(org, { level: 'workspace', id: 'shop' }, fragment('w-shop.hero@1'))
    const first = made.body.output.revision.revision
    await org.ok('material.activate', {
      id: 'w-shop.hero@1',
      expectedVersion: 1,
      revision: first,
      note: NOTE
    })
    await org.manifest('site', [
      { kind: 'part', id: 'ui.box@1' },
      { kind: 'part', id: 'ui.text@1' }
    ])
    await org.save('site', [blueprintArtifact('home', null, { tag: 'w-shop.hero@1' })])
    expect((await org.draft('site')).pins).toEqual([
      { materialId: 'w-shop.hero@1', revision: first }
    ])
    const second = (
      await org.ok('material.revise', {
        id: 'w-shop.hero@1',
        expectedVersion: 2,
        note: NOTE,
        descriptor: fragment('w-shop.hero@1', 'ui.text@1')
      })
    ).revision.revision
    expect((await org.draft('site')).pins[0].revision).toBe(first)
    const draft = await org.draft('site')
    await org.ok('draft.pin', {
      project: 'site',
      expectedVersion: draft.version,
      pins: [{ materialId: 'w-shop.hero@1', revision: second }]
    })
    expect((await org.draft('site')).pins[0].revision).toBe(second)
    const usages = await org.read('material.usages', { id: 'w-shop.hero@1' })
    expect(usages.items).toHaveLength(1)
    expect(usages.items[0]).toMatchObject({ project: 'site' })
    const summary = (await org.read('material.list', { project: 'site', limit: 200 })).items.find(
      (item: { id: string }) => item.id === 'w-shop.hero@1'
    )
    expect(summary.usageCount).toBe(1)
    await org.project('q', 'ops')
    const hidden = await org.cmd(
      'draft.pin',
      {
        idempotencyKey: key(),
        project: 'q',
        expectedVersion: 0,
        pins: [{ materialId: 'w-shop.hero@1', revision: second }]
      },
      org.owner.session,
      'ops'
    )
    expect(codeOf(hidden)).toBe('MATERIAL_REVISION_HIDDEN')
    const runtime = await org.read('draft.runtime', { project: 'site' })
    expect(runtime.data.map((entry: { id: string }) => entry.id)).toEqual(['w-shop.hero@1'])
    expect(runtime.data[0].revision).toBe(second)
  })

  it('saves working copies with versions and restores with a backup', async () => {
    const org = await fixture()
    const made = await create(org, { level: 'workspace', id: 'shop' }, fragment('w-shop.hero@1'))
    const first = made.body.output.revision.revision
    await org.ok('material.saveDraft', {
      id: 'w-shop.hero@1',
      expectedVersion: 1,
      descriptor: fragment('w-shop.hero@1', 'ui.text@1')
    })
    expect(
      codeOf(
        await org.cmd('material.saveDraft', {
          idempotencyKey: key(),
          id: 'w-shop.hero@1',
          expectedVersion: 1,
          descriptor: fragment('w-shop.hero@1')
        })
      )
    ).toBe('VERSION_CONFLICT')
    const restored = await org.ok('material.restore', {
      id: 'w-shop.hero@1',
      expectedVersion: 2,
      revision: first,
      note: NOTE
    })
    expect(restored.backup).toMatch(/^revision:/)
    expect(restored.restore).toMatch(/^revision:/)
    const got = await org.read('material.get', { id: 'w-shop.hero@1' })
    expect(got.workingCopy.descriptor.fragment.node.tag).toBe('ui.box@1')
    expect(got.material.active).toBeUndefined()
    const history = await org.read('material.history', { id: 'w-shop.hero@1' })
    expect(history.items.map((item: { origin?: string }) => item.origin)).toEqual([
      'restore',
      'backup',
      'revise'
    ])
    const graph = await org.read('material.graph', {
      root: 'w-shop.hero@1',
      depth: 2,
      project: 'site'
    })
    expect(graph.graph.nodes.map((node: { id: string }) => node.id)).toContain('w-shop.hero@1')
    expect(graph.graph.truncated).toBe(false)
    const one = await org.read('material.graph', {
      root: 'w-shop.hero@1',
      depth: 2,
      maxNodes: 1,
      project: 'site'
    })
    expect(one.graph.nodes).toHaveLength(1)
  })
  it('checks material writes against the scope the id names', async () => {
    const org = await fixture()
    await create(org, { level: 'tenant', id: org.tenant }, fragment(`t-${org.tenant}.card@1`))
    await create(org, { level: 'workspace', id: 'shop' }, fragment('w-shop.hero@1'))
    const writer = await org.member('w@x.io', [{ scope: { workspace: 'shop' }, access: 'write' }])
    const tenantWrite = await org.cmd(
      'material.saveDraft',
      {
        idempotencyKey: key(),
        id: `t-${org.tenant}.card@1`,
        expectedVersion: 1,
        descriptor: fragment(`t-${org.tenant}.card@1`)
      },
      writer.session
    )
    expect(codeOf(tenantWrite)).toBe('AUTH_FORBIDDEN')
    await org.ok(
      'material.saveDraft',
      { id: 'w-shop.hero@1', expectedVersion: 1, descriptor: fragment('w-shop.hero@1') },
      writer.session
    )
  })

  it('drops dangling edges to invisible or missing materials in material.graph when not truncated', async () => {
    /** Fixture with a fragment referencing a missing material. */
    const org = await Org.open()
    open.push(org)
    await org.ok('material.create', {
      scope: { level: 'workspace', id: 'shop' },
      note: NOTE,
      descriptor: fragment('w-shop.outer@1', 'w-ops.missing@1')
    })
    const result = await org.read('material.graph', { root: 'w-shop.outer@1', depth: 2 })
    expect(result.graph.truncated).toBe(false)
    expect(result.graph.nodes.map((node: { id: string }) => node.id)).toEqual(['w-shop.outer@1'])
    expect(result.graph.edges).toEqual([])
  })

  it('rejects tenant-scoped material commands through a missing or unauthorized workspace', async () => {
    /** Fixture with a tenant material and a member limited to the `shop` workspace. */
    const org = await fixture()
    /** Tenant material id. */
    const tenantMaterialId = `t-${org.tenant}.card@1`
    expect(
      (await create(org, { level: 'tenant', id: org.tenant }, fragment(tenantMaterialId))).status
    ).toBe(200)
    /** Member with read access only on `shop` (no access on `ops`). */
    const shopOnly = await org.member('shop-only@x.io', [
      { scope: { workspace: 'shop' }, access: 'read' }
    ])

    // Owner hitting a nonexistent workspace route must get SCOPE_NOT_FOUND on both read and write.
    expect(
      codeOf(await org.cmd('material.get', { id: tenantMaterialId }, org.owner.session, 'missing'))
    ).toBe('SCOPE_NOT_FOUND')
    expect(
      codeOf(
        await org.cmd(
          'material.saveDraft',
          {
            idempotencyKey: key(),
            id: tenantMaterialId,
            expectedVersion: 1,
            descriptor: fragment(tenantMaterialId, 'ui.text@1')
          },
          org.owner.session,
          'missing'
        )
      )
    ).toBe('SCOPE_NOT_FOUND')

    // Member without `ops` visibility must be refused through `ops`, while allowed through `shop`.
    expect(
      codeOf(await org.cmd('material.get', { id: tenantMaterialId }, shopOnly.session, 'ops'))
    ).toBe('SCOPE_NOT_FOUND')
    expect(
      (await org.cmd('material.get', { id: tenantMaterialId }, shopOnly.session, 'shop')).status
    ).toBe(200)
  })
})
