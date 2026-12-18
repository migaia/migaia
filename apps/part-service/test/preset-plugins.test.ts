/**
 * A preset decides which plugins a new project starts with, so the presets page must know which
 * plugins exist, what each is for, and which do the same job. The service offers that list from its
 * rules, refuses a plugin it does not offer or two plugins for one job, and lets a saved preset be
 * edited. A `preset` material had no effect on projects, so it can no longer be saved as one.
 */
import { globSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { PartCatalogErrorCode } from '../src/error-code.ts'
import type { IAnswer } from './identity/harness.ts'
import { codeOf, Org } from './org.ts'

/** Open fixtures closed after each test. */
const open: Org[] = []

/** Packages folder holding every platform plugin. */
const PACKAGES = join(import.meta.dirname, '../../../packages')

/** One plugin the list offers. */
type IOffered = {
  readonly id: string
  readonly title: { readonly zh: string; readonly en: string }
  readonly description: { readonly zh: string; readonly en: string }
}

/** One group of offered plugins. */
type IOfferedGroup = {
  readonly id: string
  readonly single: boolean
  readonly plugins: readonly IOffered[]
}

afterEach(async () => {
  for (const org of open.splice(0)) await org.close()
})

/** Fresh fixture with owner and workspaces `shop` and `ops`. */
async function fixture(): Promise<Org> {
  const org = await Org.open()
  open.push(org)
  return org
}

/** Posts `body` to the preset command `name` of the tenant, or of `workspace`. */
function preset(
  org: Org,
  name: string,
  body: Readonly<Record<string, unknown>>,
  workspace?: string,
  session = org.owner.session
): Promise<IAnswer> {
  /** Scope path. */
  const scope = workspace === undefined ? `/t/${org.tenant}` : `/t/${org.tenant}/w/${workspace}`
  return org.h.request('POST', `${scope}/cmd/${name}`, { input: body }, { session })
}

/** Groups the service offers. */
async function offered(org: Org): Promise<readonly IOfferedGroup[]> {
  const answer = await preset(org, 'preset.plugins', {})
  expect(answer.status).toBe(200)
  return answer.body.output.groups as readonly IOfferedGroup[]
}

/** Text of file `path` in project `project` of workspace `shop`. */
async function fileText(org: Org, project: string, path: string): Promise<string> {
  const base = `/t/${org.tenant}/w/shop/p/${project}`
  const tree = await org.h.request('GET', `${base}/tree`, undefined, { session: org.owner.session })
  const entry = (tree.body.files as { path: string; hash: string }[]).find((f) => f.path === path)
  const blob = await org.h.request(
    'GET',
    `${base}/tree/blobs/${encodeURIComponent(entry?.hash ?? '')}`,
    undefined,
    { session: org.owner.session }
  )
  return blob.text
}

describe('plugins a preset offers', () => {
  it('name what each is for in both languages and exist on the platform', async () => {
    const groups = await offered(await fixture())
    /** Names of the plugin manifests in the repository. */
    const known = new Set(
      globSync('part-plugin-*/{,src/*/}plugin.json', { cwd: PACKAGES }).map(
        (file) =>
          (JSON.parse(readFileSync(join(PACKAGES, file), 'utf8')) as { readonly name: string }).name
      )
    )
    const plugins = groups.flatMap((group) => group.plugins)
    expect(plugins.length).toBeGreaterThan(8)
    expect(new Set(plugins.map((plugin) => plugin.id)).size).toBe(plugins.length)
    for (const plugin of plugins) {
      expect(known, plugin.id).toContain(plugin.id)
      expect(plugin.title.zh, plugin.id).not.toBe('')
      expect(plugin.description.zh, plugin.id).toMatch(/[一-龥]/)
      expect(plugin.description.en, plugin.id).not.toBe('')
    }
    expect(groups.find((group) => group.id === 'state')?.single).toBe(true)
  })

  it('are enabled and installed in a project started from the preset', async () => {
    const org = await fixture()
    /** First plugin of every group that takes one, and every plugin of the others. */
    const chosen = (await offered(org)).flatMap((group) =>
      (group.single ? group.plugins.slice(0, 1) : group.plugins).map((plugin) => plugin.id)
    )
    const saved = await preset(org, 'preset.create', {
      id: 'full',
      name: 'Full',
      defaultPlugins: chosen
    })
    expect(saved.status, saved.text).toBe(200)
    await org.ok('org.createProject', { id: 'full-app', title: 'Full app', preset: 'full' })
    const config = await fileText(org, 'full-app', 'part.config.ts')
    for (const id of chosen) expect(config).toContain(`'${id}'`)
    const manifest = JSON.parse(await fileText(org, 'full-app', 'package.json'))
    expect(manifest.dependencies).toHaveProperty('zustand')
    expect(manifest.dependencies).toHaveProperty('react-hook-form')
  })

  it('refuse a plugin that does not exist and two plugins for one job', async () => {
    const org = await fixture()
    for (const plugins of [['no-such-plugin'], ['store-zustand', 'store-jotai']]) {
      const answer = await preset(org, 'preset.create', {
        id: 'bad',
        name: 'Bad',
        defaultPlugins: plugins
      })
      expect(answer.status, plugins.join()).toBe(422)
      expect(codeOf(answer)).toBe(PartCatalogErrorCode.commandInputInvalid)
      expect(answer.text).toContain('defaultPlugins')
    }
  })
})

describe('editing a preset', () => {
  it('raises its version, keeps what is not sent and reaches the next project', async () => {
    const org = await fixture()
    await preset(org, 'preset.create', {
      id: 'brand',
      name: 'Brand',
      tailwind: { lightVars: { '--accent': 'oklch(0.6 0.2 30)' } }
    })
    const edited = await preset(org, 'preset.update', {
      id: 'brand',
      name: 'Brand two',
      defaultPlugins: ['chart-recharts']
    })
    expect(edited.status, edited.text).toBe(200)
    expect(edited.body.output.preset).toMatchObject({
      id: 'brand',
      name: 'Brand two',
      version: 2,
      defaultPlugins: ['chart-recharts'],
      tailwind: { lightVars: { '--accent': 'oklch(0.6 0.2 30)' } }
    })
    const created = await org.ok('org.createProject', {
      id: 'late',
      title: 'Late',
      preset: 'brand'
    })
    expect(created.project.preset).toEqual({ id: 'brand', version: 2 })
    expect(await fileText(org, 'late', 'part.config.ts')).toContain("'chart-recharts'")
  })

  it('changes only the preset of the scope it is sent to', async () => {
    const org = await fixture()
    await preset(org, 'preset.create', { id: 'brand', name: 'Org' })
    expect((await preset(org, 'preset.update', { id: 'brand', name: 'Shop' }, 'shop')).status).toBe(
      404
    )
    await preset(org, 'preset.create', { id: 'brand', name: 'Shop' }, 'shop')
    const edited = await preset(org, 'preset.update', { id: 'brand', name: 'Shop two' }, 'shop')
    expect(edited.status, edited.text).toBe(200)
    const listed = await preset(org, 'preset.list', {})
    expect(listed.body.presets).toMatchObject([{ id: 'brand', name: 'Org', version: 1 }])
  })

  it('checks plugins and who may edit', async () => {
    const org = await fixture()
    await preset(org, 'preset.create', { id: 'brand', name: 'Brand' })
    const unknown = await preset(org, 'preset.update', { id: 'brand', defaultPlugins: ['nope'] })
    expect(unknown.status).toBe(422)
    const member = await org.member('m@x.io')
    const refused = await preset(
      org,
      'preset.update',
      { id: 'brand', name: 'Mine' },
      undefined,
      member.session
    )
    expect(refused.status).toBe(403)
  })
})

describe('presets outside the presets page', () => {
  it('cannot be saved as a material', async () => {
    const org = await fixture()
    const answer = await preset(org, 'governance.upsert', {
      id: 'web',
      kind: 'preset',
      scope: 'org',
      name: 'Web',
      source: '{ "id": "web", "plugins": [] }'
    })
    expect(answer.status).toBe(422)
    expect(codeOf(answer)).toBe(PartCatalogErrorCode.commandInputInvalid)
  })

  it('are counted in the overview of shared materials', async () => {
    const org = await fixture()
    await preset(org, 'preset.create', { id: 'brand', name: 'Brand' })
    await preset(org, 'preset.create', { id: 'shop-brand', name: 'Shop' }, 'shop')
    const summary = await preset(org, 'governance.orgSummary', {})
    const row = (summary.body.output.matrix as Record<string, unknown>[]).find(
      (entry) => entry.kind === 'preset'
    )
    expect(row).toMatchObject({ orgCount: 1, wsOverrideCount: 1 })
  })
})
