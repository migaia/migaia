/**
 * A workspace keeps its own presets. A preset saved in a workspace is listed and usable only there;
 * a project in that workspace starts from the workspace's preset before an organization preset of
 * the same id, and other workspaces and the organization list never show it.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { PartCatalogErrorCode } from '../src/error-code.ts'
import { codeOf, Org } from './org.ts'

/** Open fixtures closed after each test. */
const open: Org[] = []

afterEach(async () => {
  for (const org of open.splice(0)) await org.close()
})

/** Preset body with `id` and the plugins its projects enable. */
function presetBody(id: string, defaultPlugins: readonly string[]) {
  return {
    id,
    name: id,
    shadcn: {
      style: 'radix-nova',
      base: 'radix',
      baseColor: 'zinc',
      iconLibrary: 'lucide',
      radius: '0.5rem'
    },
    tailwind: { lightVars: {}, darkVars: {} },
    components: [],
    defaultPlugins
  }
}

/** Ids of the presets `path` lists. */
async function listedIds(org: Org, path: string): Promise<readonly string[]> {
  /** List answer. */
  const answer = await org.h.request('GET', path, undefined, { session: org.owner.session })
  expect(answer.status, path).toBe(200)
  return (answer.body.presets as readonly { readonly id: string }[]).map((p) => p.id)
}

/** Text of file `path` in project `project` of `workspace`. */
async function fileText(org: Org, workspace: string, project: string, path: string) {
  /** Project base path. */
  const base = `/t/${org.tenant}/w/${workspace}/p/${project}`
  /** Tree listing. */
  const tree = await org.h.request('GET', `${base}/tree`, undefined, {
    session: org.owner.session
  })
  /** Entry of the file. */
  const entry = (tree.body.files as { path: string; hash: string }[]).find((f) => f.path === path)
  /** Blob answer. */
  const blob = await org.h.request(
    'GET',
    `${base}/tree/blobs/${encodeURIComponent(entry?.hash ?? '')}`,
    undefined,
    { session: org.owner.session }
  )
  return blob.text
}

describe('workspace presets', () => {
  it('are listed and usable only in their workspace', async () => {
    /** Fixture with owner and workspaces `shop` and `ops`. */
    const org = await Org.open()
    open.push(org)
    /** Saved workspace preset. */
    const saved = await org.h.request(
      'POST',
      `/t/${org.tenant}/w/shop/presets`,
      presetBody('shop-brand', []),
      { session: org.owner.session }
    )
    expect(saved.status).toBe(200)
    expect((saved.body.preset as { readonly scope: unknown }).scope).toEqual({
      level: 'workspace',
      tenant: org.tenant,
      workspace: 'shop'
    })
    expect(await listedIds(org, `/t/${org.tenant}/w/shop/presets`)).toContain('shop-brand')
    expect(await listedIds(org, `/t/${org.tenant}/w/ops/presets`)).not.toContain('shop-brand')
    expect(await listedIds(org, `/t/${org.tenant}/presets`)).not.toContain('shop-brand')
    /** The command alias lists the same. */
    const listed = await org.h.request(
      'POST',
      `/t/${org.tenant}/w/shop/cmd/preset.list`,
      {},
      { session: org.owner.session }
    )
    expect(
      (listed.body.output.presets as readonly { readonly id: string }[]).map((p) => p.id)
    ).toContain('shop-brand')
    /** A project in the workspace starts from it; one in another workspace is refused. */
    const created = await org.ok('org.createProject', {
      id: 'shopped',
      title: 'Shopped',
      preset: 'shop-brand'
    })
    expect(created.project.preset).toEqual({ id: 'shop-brand', version: 1 })
    /** Refusal in `ops`. */
    const refused = await org.cmd(
      'org.createProject',
      { idempotencyKey: 'k-ops-refused', id: 'opsed', title: 'Opsed', preset: 'shop-brand' },
      org.owner.session,
      'ops'
    )
    expect(refused.status).toBe(422)
    expect(codeOf(refused)).toBe(PartCatalogErrorCode.commandInputInvalid)
  })

  it('win over an organization preset of the same id inside their workspace', async () => {
    /** Fixture with owner and workspaces `shop` and `ops`. */
    const org = await Org.open()
    open.push(org)
    for (const [path, plugins] of [
      [`/t/${org.tenant}/presets`, []],
      [`/t/${org.tenant}/w/shop/presets`, ['chart-recharts']]
    ] as const) {
      /** Save answer. */
      const answer = await org.h.request('POST', path, presetBody('brand', plugins), {
        session: org.owner.session
      })
      expect(answer.status, path).toBe(200)
    }
    await org.ok('org.createProject', { id: 'in-shop', title: 'In shop', preset: 'brand' })
    await org.ok(
      'org.createProject',
      { id: 'in-ops', title: 'In ops', preset: 'brand' },
      org.owner.session,
      'ops'
    )
    expect(await fileText(org, 'shop', 'in-shop', 'part.config.ts')).toContain("'chart-recharts'")
    expect(await fileText(org, 'ops', 'in-ops', 'part.config.ts')).not.toContain("'chart-recharts'")
  })
})
