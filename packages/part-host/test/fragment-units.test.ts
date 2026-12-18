/**
 * A page split into fragments stays editable as one project: renaming a unit also rewrites the
 * fragments that use it, a fragment itself can be renamed and removed, and the strict check tells
 * which page or fragment holds more nodes than one agent read returns.
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  buildGraph,
  checkProject,
  executeEditCommand,
  expandPageTree,
  HostErrorCode,
  MAX_TREE_NODES,
  queryTrace,
  removeUnit,
  renameAddress,
  resolveAddressOrThrow,
  scanProject
} from '../src/index.ts'

/** Temporary project roots removed after each test. */
const roots: string[] = []

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

/** Project of `files` besides its identity file. */
function project(files: Readonly<Record<string, unknown>>): string {
  /** Project root. */
  const root = mkdtempSync(join(tmpdir(), 'fragment-units-'))
  roots.push(root)
  const all = { 'part.project.json': { org: 'acme', project: 'demo' }, ...files }
  for (const [path, content] of Object.entries(all)) {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(
      join(root, path),
      typeof content === 'string' ? content : `${JSON.stringify(content, null, 2)}\n`
    )
  }
  return root
}

/** Parsed JSON file `path` of project `root`. */
function json(root: string, path: string): any {
  return JSON.parse(readFileSync(join(root, path), 'utf8'))
}

/** Page using fragment `bar`, which uses fragment `badge` and store `prefs`. */
const SPLIT = {
  'stores/prefs.ts': `import { defineStore } from '@migaia/part-host'\nexport const initial = { a: '' }\nexport default defineStore({ initial: 'initial' })\n`,
  'pages/home.json': {
    id: 'home',
    route: '/',
    root: { id: 'r', part: 'box', children: [{ id: 'bar', part: '', fragment: 'bar' }] }
  },
  'fragments/bar.json': {
    id: 'bar',
    root: {
      id: 'bar',
      part: 'box',
      bind: { title: { store: 'prefs', select: 'a' } },
      children: [{ id: 'badge', part: '', fragment: 'badge' }]
    }
  },
  'fragments/badge.json': { id: 'badge', root: { id: 'badge', part: 'box' } }
}

describe('units of a page split into fragments', () => {
  it('rewrites the fragments that use a renamed unit', async () => {
    const root = project(SPLIT)
    const result = await renameAddress(root, 'store:prefs', 'store:settings')
    expect(json(root, 'fragments/bar.json').root.bind.title.store).toBe('settings')
    expect(result.updatedFiles).toContain('fragments/bar.json')
  })

  it('renames a fragment with every use of it', async () => {
    const root = project(SPLIT)
    const result = await renameAddress(root, 'fragment:badge', 'fragment:pill')
    expect(result.to).toBe('fragment:pill')
    expect(existsSync(join(root, 'fragments/badge.json'))).toBe(false)
    expect(json(root, 'fragments/pill.json').id).toBe('pill')
    expect(json(root, 'fragments/bar.json').root.children[0]).toMatchObject({
      id: 'badge',
      fragment: 'pill'
    })
    await renameAddress(root, 'fragment:bar', 'fragment:top-bar')
    expect(json(root, 'pages/home.json').root.children[0].fragment).toBe('top-bar')
    await expect(renameAddress(root, 'fragment:pill', 'fragment:top-bar')).rejects.toMatchObject({
      code: HostErrorCode.UNIT_EXISTS
    })
  })

  it('removes a fragment only when nothing uses it', async () => {
    const root = project(SPLIT)
    await expect(removeUnit(root, 'fragment:badge')).rejects.toMatchObject({
      code: HostErrorCode.UNIT_REFERENCED
    })
    writeFileSync(
      join(root, 'pages/home.json'),
      JSON.stringify({ id: 'home', route: '/', root: { id: 'r', part: 'box' } })
    )
    expect((await removeUnit(root, 'fragment:bar')).address).toBe('fragment:bar')
    expect(existsSync(join(root, 'fragments/bar.json'))).toBe(false)
  })

  it('reports a page or fragment with more nodes than one read returns', async () => {
    /** Tree of `count` nodes. */
    const tree = (count: number) => ({
      id: 'r',
      part: 'box',
      children: Array.from({ length: count - 1 }, (_, index) => ({ id: `n${index}`, part: 'box' }))
    })
    const root = project({
      'pages/fits.json': { id: 'fits', route: '/', root: tree(MAX_TREE_NODES) },
      'pages/big.json': { id: 'big', route: '/big', root: tree(MAX_TREE_NODES + 1) },
      'fragments/large.json': { id: 'large', root: tree(MAX_TREE_NODES + 1) }
    })
    const scanned = await scanProject(root)
    const found = checkProject(scanned, { strict: true }).filter(
      (finding) => finding.code === HostErrorCode.TREE_TOO_LARGE
    )
    expect(found.map((finding) => finding.address).toSorted()).toEqual([
      'fragment:large',
      'page:big'
    ])
    expect(
      checkProject(scanned).some((finding) => finding.code === HostErrorCode.TREE_TOO_LARGE)
    ).toBe(false)
  })

  it('lets a fragment read the row and context all its uses stand in', async () => {
    /** Page whose rows, inside context `prefs`, render the fragment `row`. */
    const inside = {
      id: 'list',
      part: 'box',
      context: 'prefs',
      template: { rows: { store: 'prefs', select: 'a' }, itemKey: 'id' },
      children: [{ id: 'use', part: '', fragment: 'row' }]
    }
    const files = {
      'stores/prefs.ts': SPLIT['stores/prefs.ts'],
      'contexts/prefs.ts': `import { defineContext } from '@migaia/part-host'\nexport default defineContext({ fields: { a: { store: 'prefs', select: 'a' } } })\n`,
      'pages/home.json': { id: 'home', route: '/', root: inside },
      'fragments/row.json': {
        id: 'row',
        root: { id: 'row', part: 'box', children: [{ id: 'cell', part: '', fragment: 'cell' }] }
      },
      'fragments/cell.json': {
        id: 'cell',
        root: {
          id: 'cell',
          part: 'box',
          bind: { title: { $item: 'name' }, note: { context: 'prefs', select: 'a' } }
        }
      }
    }
    /** Problems about rows and contexts. */
    const problems = async (root: string) =>
      buildGraph(await scanProject(root)).problems.filter((text) =>
        /outside a template|no ancestor provides/.test(text)
      )
    expect(await problems(project(files))).toEqual([])
    /** A second use outside any row and context. */
    const outside = {
      id: 'about',
      route: '/about',
      root: { id: 'r', part: 'box', children: [{ id: 'use', part: '', fragment: 'row' }] }
    }
    expect(await problems(project({ ...files, 'pages/about.json': outside }))).toHaveLength(2)
  })

  it('points from the old address of a moved node to its fragment', async () => {
    const root = project(SPLIT)
    const scanned = await scanProject(root)
    expect(() => resolveAddressOrThrow(scanned, buildGraph(scanned), 'node:home/badge')).toThrow(
      /did you mean: node:fragment:ba(r|dge)\/badge, node:fragment:ba(r|dge)\/badge/
    )
  })

  it('names the pages an event reaches through fragments', async () => {
    const root = project({
      ...SPLIT,
      'pages/edit.json': {
        id: 'edit',
        route: '/edit',
        root: {
          id: 'e',
          part: 'box',
          on: { press: { steps: [{ set: { store: 'prefs', select: 'a' }, value: 'x' }] } }
        }
      }
    })
    const trace = queryTrace(buildGraph(await scanProject(root)), 'edit', 'e', 'press')
    expect(trace?.affectedPages).toEqual(['home'])
  })

  /** Page that fills slot `content` of fragment `shell`, whose placeholder stands deeper. */
  const SHELL = {
    'pages/home.json': {
      id: 'home',
      route: '/',
      root: {
        id: 'page',
        part: '',
        fragment: 'shell',
        slots: { content: { id: 'article', part: 'box' } }
      }
    },
    'fragments/shell.json': {
      id: 'shell',
      slots: { content: { required: true } },
      root: {
        id: 'shell',
        part: 'box',
        children: [{ id: 'body', part: 'box', children: [{ slot: 'content' }] }]
      }
    }
  }

  /** Ids of the composed page `home` of project `root`. */
  async function composedIds(root: string): Promise<string> {
    const scanned = await scanProject(root)
    const page = scanned.pages.find((entry) => entry.id === 'home')!
    return JSON.stringify(expandPageTree(scanned, page.root))
  }

  it('keeps a slot filled when its placeholder moves into a fragment of its own', async () => {
    const root = project(SHELL)
    expect(await composedIds(root)).toContain('"article"')
    executeEditCommand(root, 'wrap-fragment', {
      page: 'fragment:shell',
      mode: 'extract',
      nodeId: 'body',
      fragmentId: 'body',
      title: { zh: '主体', en: 'Body' }
    })
    expect(json(root, 'fragments/body.json').slots).toEqual({ content: {} })
    expect(json(root, 'fragments/shell.json').root.children[0].slots).toEqual({
      content: { slot: 'content' }
    })
    expect(await composedIds(root)).toContain('"article"')
    const scanned = await scanProject(root)
    expect(
      checkProject(scanned, { strict: true }).filter((finding) => /slot/i.test(finding.message))
    ).toEqual([])
  })

  it('reports a placeholder of a slot its fragment does not declare', async () => {
    const { slots: _slots, ...undeclared } = SHELL['fragments/shell.json']
    const root = project({
      'pages/home.json': {
        id: 'home',
        route: '/',
        root: { id: 'page', part: '', fragment: 'shell' }
      },
      'fragments/shell.json': undeclared
    })
    expect(
      checkProject(await scanProject(root)).some(
        (finding) =>
          finding.message.includes(HostErrorCode.UNKNOWN_SLOT) &&
          finding.message.includes('"content"')
      )
    ).toBe(true)
  })
})
