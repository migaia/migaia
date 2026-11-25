import { afterEach, describe, expect, it } from 'vitest'
import { ProjectIndexFacts } from '../src/project-facts.ts'
import { codeOf, key, Org } from './org.ts'

/** Fixtures to close. */
const open: Org[] = []

afterEach(async () => {
  for (const org of open.splice(0)) await org.close()
})

/** Opens a fixture with `bob` holding workspace write in `shop`. */
async function fixture() {
  const org = await Org.open()
  open.push(org)
  const bob = await org.member('b@x.io', [{ scope: { workspace: 'shop' }, access: 'write' }])
  return { org, bob }
}

describe('project records and states', () => {
  it('creates, refuses duplicates, archives and unarchives', async () => {
    const { org, bob } = await fixture()
    const created = await org.ok('org.createProject', { id: 'shop-site', title: 'Shop' })
    expect(created.project.createdBy).toBe(org.owner.id)
    expect(created.project.version).toBe(1)
    const again = await org.cmd('org.createProject', {
      idempotencyKey: key(),
      id: 'shop-site',
      title: 'x'
    })
    expect(codeOf(again)).toBe('PROJECT_EXISTS')
    expect(again.body.project).toMatchObject({ id: 'shop-site' })
    await org.ok('org.archiveProject', { project: 'shop-site' })
    const write = await org.cmd('draft.save', {
      idempotencyKey: key(),
      project: 'shop-site',
      expectedVersion: 0,
      artifacts: []
    })
    expect(codeOf(write)).toBe('PROJECT_ARCHIVED')
    expect((await org.cmd('draft.get', { project: 'shop-site' })).status).toBe(200)
    expect(
      codeOf(await org.cmd('org.archiveProject', { idempotencyKey: key(), project: 'shop-site' }))
    ).toBe('PROJECT_ARCHIVED')
    const listed = await org.read('org.listProjects', {})
    expect(listed.items.map((item: { id: string }) => item.id)).toEqual(['site'])
    const all = await org.read('org.listProjects', { includeArchived: true })
    expect(all.items.map((item: { id: string }) => item.id).sort()).toEqual(['shop-site', 'site'])
    await org.ok('org.unarchiveProject', { project: 'shop-site' })
    const before = await org.h.store.kv.json(`t/${org.tenant}/w/shop/p/shop-site/project`)
    await org.ok('org.unarchiveProject', { project: 'shop-site' })
    expect(await org.h.store.kv.json(`t/${org.tenant}/w/shop/p/shop-site/project`)).toEqual(before)
    expect(
      (
        await org.cmd('draft.save', {
          idempotencyKey: key(),
          project: 'shop-site',
          expectedVersion: 0,
          artifacts: []
        })
      ).status
    ).toBe(200)
    expect(
      codeOf(
        await org.cmd(
          'org.createProject',
          { idempotencyKey: key(), id: 'x', title: 'x' },
          bob.session
        )
      )
    ).toBe(undefined)
  })

  it('updates by field with expectedVersion and field-level permission', async () => {
    const { org, bob } = await fixture()
    await org.grant(bob.id, { workspace: 'shop', project: 'site' }, 'write')
    const stale = await org.cmd('org.updateProject', {
      idempotencyKey: key(),
      project: 'site',
      expectedVersion: 9,
      title: 'T'
    })
    expect(codeOf(stale)).toBe('VERSION_CONFLICT')
    const updated = await org.ok(
      'org.updateProject',
      { project: 'site', expectedVersion: 1, title: 'New', settings: { saveRetention: 3 } },
      bob.session
    )
    expect(updated.project).toMatchObject({
      title: 'New',
      version: 2,
      settings: { saveRetention: 3 }
    })
    const env = await org.cmd(
      'org.updateProject',
      {
        idempotencyKey: key(),
        project: 'site',
        expectedVersion: 2,
        environments: { dev: { previewUrl: 'https://preview.example' } }
      },
      bob.session
    )
    expect(codeOf(env)).toBe('AUTH_FORBIDDEN')
    expect(await org.read('preview.url', { project: 'site', env: 'dev' })).toEqual({ url: null })
    await org.ok('org.updateProject', {
      project: 'site',
      expectedVersion: 2,
      environments: { dev: { previewUrl: 'https://preview.example' } }
    })
    expect((await org.read('preview.url', { project: 'site', env: 'dev' })).url).toMatch(
      /^https:\/\/preview\.example/
    )
  })

  it('deletes, hides from callers without the delete right, restores', async () => {
    const { org, bob } = await fixture()
    await org.project('old')
    await org.project('arch')
    expect(
      codeOf(
        await org.cmd('org.deleteProject', { idempotencyKey: key(), project: 'old', confirm: 'x' })
      )
    ).toBe('COMMAND_INPUT_INVALID')
    expect(
      codeOf(
        await org.cmd(
          'org.deleteProject',
          { idempotencyKey: key(), project: 'old', confirm: 'old' },
          bob.session
        )
      )
    ).toBe('AUTH_FORBIDDEN')
    const deleted = await org.ok('org.deleteProject', { project: 'old', confirm: 'old' })
    expect(deleted.purgeInSeconds).toBe(30 * 86400)
    expect((await org.h.store.kv.scan('purge/')).map((entry) => entry.key)).toHaveLength(1)
    const again = await org.ok('org.deleteProject', { project: 'old', confirm: 'old' })
    expect(again.purgeInSeconds).toBe(deleted.purgeInSeconds)
    expect(codeOf(await org.cmd('draft.get', { project: 'old' }, bob.session))).toBe(
      'SCOPE_NOT_FOUND'
    )
    expect((await org.cmd('draft.get', { project: 'old' })).status).toBe(200)
    expect(
      codeOf(
        await org.cmd('draft.save', {
          idempotencyKey: key(),
          project: 'old',
          expectedVersion: 0,
          artifacts: []
        })
      )
    ).toBe('PROJECT_ARCHIVED')
    await org.ok('org.unarchiveProject', { project: 'old' })
    expect(
      (await org.h.store.kv.json<{ deletedAt?: string }>(`t/${org.tenant}/w/shop/p/old/project`))
        ?.deletedAt
    ).toBeDefined()
    const removed = await org.read('org.listProjects', { deleted: true })
    expect(removed.items.map((item: { id: string }) => item.id)).toEqual(['old'])
    expect(removed.items[0].purgeInSeconds).toBeGreaterThan(0)
    expect((await org.read('org.listProjects', { deleted: true }, bob.session)).items).toEqual([])
    const taken = await org.cmd('org.createProject', {
      idempotencyKey: key(),
      id: 'old',
      title: 'o'
    })
    expect(codeOf(taken)).toBe('PROJECT_EXISTS')
    expect(taken.body.project).toBeDefined()
    const hidden = await org.cmd(
      'org.createProject',
      { idempotencyKey: key(), id: 'old', title: 'o' },
      bob.session
    )
    expect(codeOf(hidden)).toBe('PROJECT_EXISTS')
    expect(hidden.body.project).toBeUndefined()
    await org.ok('org.archiveProject', { project: 'arch' })
    await org.ok('org.deleteProject', { project: 'arch', confirm: 'arch' })
    await org.ok('org.restoreProject', { project: 'old' })
    expect((await org.cmd('draft.get', { project: 'old' }, bob.session)).status).toBe(200)
    expect(await org.h.store.kv.scan('purge/')).toHaveLength(1)
    await org.ok('org.restoreProject', { project: 'old' })
  })

  it('keeps the project index in step with records (facts port)', async () => {
    const { org } = await fixture()
    await org.project('a')
    await org.project('b')
    await org.ok('org.archiveProject', { project: 'a' })
    await org.ok('org.deleteProject', { project: 'b', confirm: 'b' })
    const facts = new ProjectIndexFacts()
    const kv = org.h.store.kv
    expect((await facts.get(kv, org.tenant, 'shop', 'a'))?.state).toBe('archived')
    expect((await facts.get(kv, org.tenant, 'shop', 'b'))?.state).toBe('deleted')
    expect(await facts.get(kv, org.tenant, 'shop', 'none')).toBeUndefined()
    const page1 = await facts.list(kv, org.tenant, 'shop', { deleted: false, limit: 1 })
    const page2 = await facts.list(kv, org.tenant, 'shop', {
      deleted: false,
      limit: 5,
      cursor: page1.cursor
    })
    expect([...page1.items, ...page2.items].map((fact) => fact.id)).toEqual(['a', 'site'])
    expect(
      (await facts.list(kv, org.tenant, 'shop', { deleted: true, limit: 5 })).items.map(
        (fact) => fact.id
      )
    ).toEqual(['b'])
    expect(
      (await kv.scan(`t/${org.tenant}/w/shop/projects/`)).map((entry) => entry.key)
    ).toHaveLength(3)
  })
})
