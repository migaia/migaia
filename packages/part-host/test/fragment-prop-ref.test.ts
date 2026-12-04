/**
 * A fragment passes a host prop to any node inside it with `{ "$prop": "<name>" }`, optionally with
 * a `default`. Expansion replaces the reference with the host's value, falls back to the default,
 * and drops the prop when neither exists. A host prop a reference consumes is not also merged onto
 * the fragment root. The project check accepts references to declared fragment props and reports a
 * reference to an undeclared one.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  buildGraph,
  checkProject,
  expandPageTree,
  scanProject,
  type IPageNode,
  type IProject
} from '../src/index.ts'

/** Temporary directories removed after each test. */
const temps: string[] = []

afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** Writes `text` to `rel` under `root`. */
function put(root: string, rel: string, text: string): void {
  mkdirSync(join(root, rel, '..'), { recursive: true })
  writeFileSync(join(root, rel), text)
}

/** Scans a project with a `box`/`label` part pair, one fragment and one page using it. */
async function projectWith(fragmentRoot: unknown, hostProps: unknown): Promise<IProject> {
  /** Project folder. */
  const root = mkdtempSync(join(tmpdir(), 'frag-prop-'))
  temps.push(root)
  put(root, 'part.project.json', JSON.stringify({ org: 'acme', project: 'props' }))
  put(
    root,
    'parts/box/index.tsx',
    `import { definePart } from '@migaia/part-host'\nexport default definePart({ component: 'Box', props: { tone: 'string' }, events: [], container: true })\nexport function Box(props: any) { return props.children ?? null }\n`
  )
  put(
    root,
    'parts/label/index.tsx',
    `import { definePart } from '@migaia/part-host'\nexport default definePart({ component: 'Label', props: { text: 'string' }, events: [] })\nexport function Label() { return null }\n`
  )
  put(
    root,
    'fragments/titled.json',
    JSON.stringify({ id: 'titled', props: { title: 'string', tone: 'string' }, root: fragmentRoot })
  )
  put(
    root,
    'pages/home.json',
    JSON.stringify({
      id: 'home',
      route: '/',
      root: { id: 'use', part: '', fragment: 'titled', props: hostProps }
    })
  )
  return scanProject(root)
}

/** Fragment root: a box whose label child reads the `title` prop. */
const TITLED_ROOT = {
  id: 'box',
  part: 'box',
  children: [
    { id: 'title', part: 'label', props: { text: { $prop: 'title', default: 'Untitled' } } }
  ]
}

/** Expanded root of the `home` page. */
function expandedHome(project: IProject): IPageNode {
  /** Home page. */
  const page = project.pages.find((candidate) => candidate.id === 'home')
  if (page === undefined) throw new Error('home page missing')
  return expandPageTree(project, page.root)
}

describe('fragment prop references', () => {
  it('passes a host prop to an inner node', async () => {
    /** Expanded page. */
    const root = expandedHome(await projectWith(TITLED_ROOT, { title: 'Orders' }))
    expect(root.children?.[0]?.props).toEqual({ text: 'Orders' })
  })

  it('uses the default when the host omits the prop', async () => {
    /** Expanded page. */
    const root = expandedHome(await projectWith(TITLED_ROOT, {}))
    expect(root.children?.[0]?.props).toEqual({ text: 'Untitled' })
  })

  it('drops the prop when there is neither a host value nor a default', async () => {
    /** Fragment root whose reference has no default. */
    const bare = {
      ...TITLED_ROOT,
      children: [{ id: 'title', part: 'label', props: { text: { $prop: 'title' } } }]
    }
    /** Expanded page. */
    const root = expandedHome(await projectWith(bare, {}))
    expect(root.children?.[0]?.props).toEqual({})
  })

  it('does not merge a consumed host prop onto the fragment root', async () => {
    /** Expanded page. */
    const root = expandedHome(await projectWith(TITLED_ROOT, { title: 'Orders', tone: 'muted' }))
    expect(root.props).toEqual({ tone: 'muted' })
  })

  it('checks cleanly when references name declared fragment props', async () => {
    /** Project using a declared reference. */
    const project = await projectWith(TITLED_ROOT, { title: 'Orders' })
    expect(buildGraph(project).problems).toEqual([])
    expect(checkProject(project).filter((finding) => finding.level === 'error')).toEqual([])
  })

  it('reports a reference to a prop the fragment does not declare', async () => {
    /** Fragment root referencing an undeclared prop. */
    const wrong = {
      ...TITLED_ROOT,
      children: [{ id: 'title', part: 'label', props: { text: { $prop: 'heading' } } }]
    }
    /** Project with the wrong reference. */
    const project = await projectWith(wrong, {})
    expect(
      checkProject(project)
        .filter((finding) => finding.level === 'error')
        .map((finding) => finding.code)
    ).toContain('FRAGMENT_PROP_UNKNOWN')
  })
})
