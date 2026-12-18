/**
 * The theme strategy picked in the new-project wizard shapes the created project: a sample card
 * part styled that way joins the project's parts. The pages stay as the preset made them, so a
 * blank project opens on an empty page.
 *
 * - Global styles read the design tokens; style hooks take every color from the page; hybrid keeps
 *   the tokens as defaults that a page may override;
 * - Each project still passes the strict project check;
 * - A scaffold applied again leaves the card as the project has it.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { buildGraph, checkProject, scanProject } from '@migaia/part-host'
import { Org } from './org.ts'

/** Open fixtures closed after each test. */
const open: Org[] = []
/** Temporary directories removed after each test. */
const temps: string[] = []

afterEach(async () => {
  for (const org of open.splice(0)) await org.close()
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** Path of the sample card. */
const CARD = 'parts/theme-card/index.tsx'

/** Files of project `id`, path to text. */
async function filesOf(org: Org, id: string): Promise<Map<string, string>> {
  const base = `/t/${org.tenant}/w/shop/p/${id}/tree`
  const session = { session: org.owner.session }
  const tree = await org.h.request('GET', base, undefined, session)
  /** Texts by path. */
  const files = new Map<string, string>()
  for (const file of tree.body.files as { readonly path: string; readonly hash: string }[]) {
    const blob = await org.h.request(
      'GET',
      `${base}/blobs/${encodeURIComponent(file.hash)}`,
      undefined,
      session
    )
    files.set(file.path, blob.text)
  }
  return files
}

/** Applies the scaffold with theme `mode`; left out, the request names no strategy. */
async function scaffold(org: Org, id: string, mode?: string) {
  const answer = await org.h.request(
    'POST',
    `/t/${org.tenant}/w/shop/p/${id}/cmd/project.applyScaffold`,
    { input: { presetId: 'admin', ...(mode === undefined ? {} : { themeStrategy: { mode } }) } },
    { session: org.owner.session }
  )
  expect(answer.status).toBe(200)
}

/** Error messages of the project check over `files`. */
async function problemsOf(files: ReadonlyMap<string, string>): Promise<readonly unknown[]> {
  const root = mkdtempSync(join(tmpdir(), 'theme-strategy-'))
  temps.push(root)
  for (const [path, text] of files) {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), text)
  }
  const project = await scanProject(root)
  return [
    ...buildGraph(project).problems,
    ...checkProject(project, { strict: true }).filter((finding) => finding.level === 'error')
  ]
}

describe('theme strategy of a new project', () => {
  it.each([
    ['admin', 'global-style', 'var(--surface)'],
    ['landing', 'style-hooks', 'var(--card-bg)'],
    ['blank', 'hybrid', 'var(--card-bg, var(--surface))']
  ])(
    'adds a %s project a %s card part and leaves its page alone',
    async (preset, mode, background) => {
      const org = await Org.open()
      open.push(org)
      await org.ok('org.createProject', { id: 'themed', title: 'Themed', preset })
      const before = await filesOf(org, 'themed')
      await scaffold(org, 'themed', mode)
      const files = await filesOf(org, 'themed')
      expect(files.get(CARD)).toContain(`background: '${background}'`)
      expect(files.get(CARD)?.includes('styleHooks')).toBe(mode !== 'global-style')
      expect(files.get('pages/home.json')).toBe(before.get('pages/home.json'))
      expect(await problemsOf(files)).toEqual([])
    }
  )

  it('opens a blank project on an empty page', async () => {
    const org = await Org.open()
    open.push(org)
    await org.ok('org.createProject', { id: 'empty', title: 'Empty', preset: 'blank' })
    await scaffold(org, 'empty', 'hybrid')
    const files = await filesOf(org, 'empty')
    const page = JSON.parse(files.get('pages/home.json') ?? '') as {
      readonly root: { readonly children: readonly unknown[] }
    }
    expect(page.root.children).toEqual([])
    // The editor lists pages by title, so a blank project's page reads as its home page.
    expect(files.get('messages/common.ts')).toContain('"app.title": "首页"')
  })

  it('writes no card when the request names no strategy', async () => {
    const org = await Org.open()
    open.push(org)
    await org.ok('org.createProject', { id: 'plain', title: 'Plain', preset: 'blank' })
    await scaffold(org, 'plain')
    expect((await filesOf(org, 'plain')).has(CARD)).toBe(false)
  })

  it('leaves the card alone when applied again', async () => {
    const org = await Org.open()
    open.push(org)
    await org.ok('org.createProject', { id: 'again', title: 'Again', preset: 'blank' })
    await scaffold(org, 'again', 'hybrid')
    const before = await filesOf(org, 'again')
    await scaffold(org, 'again', 'global-style')
    expect((await filesOf(org, 'again')).get(CARD)).toBe(before.get(CARD))
  })
})
