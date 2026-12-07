/**
 * A project created from an organization's own preset starts with that preset: its default plugins
 * are enabled and in `package.json`, its light and dark colors are the theme tokens, and the
 * project records which preset version it came from. A preset id that names no built-in or saved
 * preset is refused instead of quietly starting the admin preset.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { PartCatalogErrorCode } from '../src/error-code.ts'
import { codeOf, Org } from './org.ts'

/** Open fixtures closed after each test. */
const open: Org[] = []

afterEach(async () => {
  for (const org of open.splice(0)) await org.close()
})

/** Text of file `path` in project `project` of workspace `shop`. */
async function fileText(org: Org, project: string, path: string): Promise<string> {
  /** Project base path. */
  const base = `/t/${org.tenant}/w/shop/p/${project}`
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

describe('projects from a custom preset', () => {
  it('start with its plugins and colors and record the preset version', async () => {
    /** Fixture with owner and workspace `shop`. */
    const org = await Org.open()
    open.push(org)
    /** Saved preset. */
    const saved = await org.h.request(
      'POST',
      `/t/${org.tenant}/presets`,
      {
        id: 'brand',
        name: 'Brand',
        shadcn: {
          style: 'radix-nova',
          base: 'radix',
          baseColor: 'zinc',
          iconLibrary: 'lucide',
          radius: '0.5rem'
        },
        tailwind: {
          lightVars: { '--accent': 'oklch(0.6 0.2 30)' },
          darkVars: { '--accent': 'oklch(0.8 0.15 30)' }
        },
        components: [],
        defaultPlugins: ['chart-recharts']
      },
      { session: org.owner.session }
    )
    expect(saved.status).toBe(200)

    /** Created project. */
    const created = await org.ok('org.createProject', {
      id: 'branded',
      title: 'Branded',
      preset: 'brand'
    })
    expect(created.project.preset).toEqual({ id: 'brand', version: 1 })
    expect(await fileText(org, 'branded', 'part.config.ts')).toContain("'chart-recharts'")
    expect(JSON.parse(await fileText(org, 'branded', 'package.json')).dependencies).toHaveProperty(
      'recharts'
    )
    /** Theme unit. */
    const theme = await fileText(org, 'branded', 'themes/tianshu.ts')
    expect(theme).toContain('"--accent": "oklch(0.6 0.2 30)"')
    expect(theme).toContain('"--accent": "oklch(0.8 0.15 30)"')
    expect(await fileText(org, 'branded', 'themes/token.css')).toContain('oklch(0.6 0.2 30)')
  })

  it('keep the preset colors when the console applies its scaffold', async () => {
    /** Fixture with owner and workspace `shop`. */
    const org = await Org.open()
    open.push(org)
    await org.h.request(
      'POST',
      `/t/${org.tenant}/presets`,
      {
        id: 'brand',
        name: 'Brand',
        shadcn: {
          style: 'radix-nova',
          base: 'radix',
          baseColor: 'zinc',
          iconLibrary: 'lucide',
          radius: '0.5rem'
        },
        tailwind: { lightVars: { '--accent': 'oklch(0.6 0.2 30)' }, darkVars: {} },
        components: [],
        defaultPlugins: []
      },
      { session: org.owner.session }
    )
    await org.ok('org.createProject', { id: 'branded', title: 'Branded', preset: 'brand' })
    /** Scaffold answer, as the console create dialog sends it. */
    const scaffold = await org.h.request(
      'POST',
      `/t/${org.tenant}/w/shop/p/branded/cmd/project.applyScaffold`,
      {
        input: {
          presetId: 'brand',
          projectKind: 'app',
          themeStrategy: { mode: 'hybrid', entryCss: 'root.css' }
        }
      },
      { session: org.owner.session }
    )
    expect(scaffold.status).toBe(200)
    expect(await fileText(org, 'branded', 'themes/token.css')).toContain('oklch(0.6 0.2 30)')
  })

  it('accept the starter cards the console offers', async () => {
    /** Fixture with owner and workspace `shop`. */
    const org = await Org.open()
    open.push(org)
    await org.ok('org.createProject', { id: 'admin-card', title: 'Admin', preset: 'nova-zinc' })
    expect(await fileText(org, 'admin-card', 'part.config.ts')).toContain("'devtools'")
    await org.ok('org.createProject', {
      id: 'landing-card',
      title: 'Landing',
      preset: 'tianshu-default'
    })
    // The landing card starts the landing starter, which has no devtools plugin.
    expect(await fileText(org, 'landing-card', 'part.config.ts')).not.toContain("'devtools'")
  })

  it('refuses a preset whose plugin is not a plugin id', async () => {
    /** Fixture with owner and workspace `shop`. */
    const org = await Org.open()
    open.push(org)
    /** Answer for a plugin name that would break the generated project config. */
    const answer = await org.h.request(
      'POST',
      `/t/${org.tenant}/presets`,
      {
        id: 'broken',
        name: 'Broken',
        shadcn: {
          style: 'radix-nova',
          base: 'radix',
          baseColor: 'zinc',
          iconLibrary: 'lucide',
          radius: '0.5rem'
        },
        tailwind: { lightVars: {}, darkVars: {} },
        components: [],
        defaultPlugins: ["chart', 'x"]
      },
      { session: org.owner.session }
    )
    expect(answer.status).toBe(422)
    expect(codeOf(answer)).toBe(PartCatalogErrorCode.commandInputInvalid)
  })

  it('refuses a preset id that names no preset', async () => {
    /** Fixture with owner and workspace `shop`. */
    const org = await Org.open()
    open.push(org)
    /** Answer for an unknown preset. */
    const answer = await org.cmd('org.createProject', {
      idempotencyKey: 'unknown-preset',
      id: 'nowhere',
      title: 'Nowhere',
      preset: 'no-such-preset'
    })
    expect(answer.status).toBe(422)
    expect(codeOf(answer)).toBe(PartCatalogErrorCode.commandInputInvalid)
  })
})
