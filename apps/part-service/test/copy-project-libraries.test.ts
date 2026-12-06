/**
 * A project that uses a library project of its workspace (`../<library>` in its library lock) keeps
 * working when copied into another workspace: the copy brings the library project along when the
 * target workspace has none of that id, in the same transaction, and leaves an existing one alone.
 * A copy within the same workspace copies no library.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { copyProject } from '../src/copy.ts'
import { prefixOf, readProject, type IProjectRef } from '../src/project-core.ts'
import { ProjectTreeStore } from '../src/project-tree/index.ts'
import { Org } from './org.ts'

/** Open fixtures closed after each test. */
const opened: Org[] = []

afterEach(async () => {
  for (const org of opened.splice(0)) await org.close()
})

/** Library lock of a project that uses the `ui-lib` project of its workspace. */
const LOCK = JSON.stringify({
  version: 1,
  libraries: { 'ui-lib': { path: '../ui-lib', version: '0.1.0' } }
})

/** Org with `shop/site` using the library project `shop/ui-lib`. */
async function openOrg(): Promise<Org> {
  /** Fresh catalog fixture with workspaces `shop` and `ops`. */
  const org = await Org.open()
  opened.push(org)
  await org.project('ui-lib')
  /** Tree push of the library project. */
  const pushedLibrary = await org.h.request(
    'PUT',
    `/t/${org.tenant}/w/shop/p/ui-lib/tree`,
    {
      base: 0,
      changes: [{ path: 'parts/price-tag.tsx', content: 'export const PriceTag = 1\n' }]
    },
    { session: org.owner.session }
  )
  expect(pushedLibrary.status).toBe(200)
  /** Tree push of the site, whose lock names the library. */
  const pushedSite = await org.h.request(
    'PUT',
    `/t/${org.tenant}/w/shop/p/site/tree`,
    {
      base: 0,
      changes: [
        { path: 'part.libs.lock.json', content: LOCK },
        { path: 'pages/home.json', content: '{"id":"home"}' }
      ]
    },
    { session: org.owner.session }
  )
  expect(pushedSite.status).toBe(200)
  return org
}

/** Paths of the tree of `ref`. */
async function treePaths(org: Org, ref: IProjectRef): Promise<string[]> {
  /** Tree head of the project. */
  const head = await new ProjectTreeStore().readHead(org.h.store.kv, prefixOf(ref))
  return Object.keys(head.files).sort()
}

describe('project copy with workspace libraries', () => {
  it('brings a used library project into a workspace that has none', async () => {
    const org = await openOrg()
    await copyProject(org.h.store, {
      source: { tenant: org.tenant, workspace: 'shop', project: 'site' },
      target: { tenant: org.tenant, workspace: 'ops', project: 'site-copy', title: 'Site copy' },
      actor: org.owner.id,
      now: '2026-12-05T00:00:00.000Z'
    })
    /** The library in the target workspace. */
    const library: IProjectRef = { tenant: org.tenant, workspace: 'ops', project: 'ui-lib' }
    expect(await readProject(org.h.store.kv, prefixOf(library))).toBeDefined()
    expect(await treePaths(org, library)).toEqual(['parts/price-tag.tsx'])
  })

  it('keeps a library project the target workspace already has', async () => {
    const org = await openOrg()
    await org.project('ui-lib', 'ops')
    await copyProject(org.h.store, {
      source: { tenant: org.tenant, workspace: 'shop', project: 'site' },
      target: { tenant: org.tenant, workspace: 'ops', project: 'site-copy', title: 'Site copy' },
      actor: org.owner.id,
      now: '2026-12-05T00:00:00.000Z'
    })
    expect(
      await treePaths(org, { tenant: org.tenant, workspace: 'ops', project: 'ui-lib' })
    ).toEqual([])
  })

  it('copies no library within the same workspace', async () => {
    const org = await openOrg()
    /** Prefix of the library project in `shop`. */
    const library = `${prefixOf({ tenant: org.tenant, workspace: 'shop', project: 'ui-lib' })}/`
    /** Keys of the library before the copy. */
    const before = (await org.h.store.kv.scan(library)).length
    await copyProject(org.h.store, {
      source: { tenant: org.tenant, workspace: 'shop', project: 'site' },
      target: { tenant: org.tenant, workspace: 'shop', project: 'site-copy', title: 'Site copy' },
      actor: org.owner.id,
      now: '2026-12-05T00:00:00.000Z'
    })
    expect((await org.h.store.kv.scan(library)).length).toBe(before)
  })
})
