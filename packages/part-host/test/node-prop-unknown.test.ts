/**
 * A page or fragment node may only set props and binds its part declares; `className` and `style`
 * are accepted on every node. A prop the part does not declare is never passed anywhere useful, so
 * the project check reports it at the node's address instead of dropping it silently (a card that
 * still sets a removed `title` shows no title).
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { checkProject, scanProject, type IFinding } from '../src/index.ts'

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

/**
 * Checks a project whose `home` page root is `pageNode` and whose `boxed` fragment root is
 * `fragmentNode`; the fragment declares `fragmentProps`.
 */
async function unknownPropFindings(
  pageNode: unknown,
  fragmentNode: unknown,
  fragmentProps: Record<string, string> = {}
): Promise<IFinding[]> {
  /** Project folder. */
  const root = mkdtempSync(join(tmpdir(), 'node-prop-'))
  temps.push(root)
  put(root, 'part.project.json', JSON.stringify({ org: 'acme', project: 'np' }))
  put(
    root,
    'parts/label/index.tsx',
    `import { definePart } from '@migaia/part-host'\nexport default definePart({ component: 'Label', props: { text: 'string' }, events: [] })\nexport function Label(props: any) { return props.text ?? null }\n`
  )
  put(
    root,
    'stores/copy.ts',
    `import { defineStore } from '@migaia/part-host'\nexport default defineStore({ initial: { caption: 'Hi' } })\n`
  )
  put(
    root,
    'fragments/boxed.json',
    JSON.stringify({ id: 'boxed', props: fragmentProps, root: fragmentNode })
  )
  put(root, 'pages/home.json', JSON.stringify({ id: 'home', route: '/', root: pageNode }))
  return checkProject(await scanProject(root)).filter(
    (finding) => finding.code === 'NODE_PROP_UNKNOWN'
  )
}

/** A label node that sets only declared props. */
const CLEAN = { id: 'ok', part: 'label', className: 'p-2', props: { text: 'Hi', className: 'x' } }

describe('node props a part does not declare', () => {
  it('accepts declared props, className and style', async () => {
    expect(await unknownPropFindings(CLEAN, { ...CLEAN, id: 'frag-ok' })).toEqual([])
  })

  it('reports an undeclared prop on a page node at its address', async () => {
    /** Findings for a page label that also sets `title`. */
    const findings = await unknownPropFindings(
      { id: 'card', part: 'label', props: { text: 'Hi', title: 'Orders' } },
      CLEAN
    )
    expect(findings.map((finding) => [finding.level, finding.address])).toEqual([
      ['error', 'node:home/card']
    ])
    expect(findings[0]?.message).toContain('"title"')
  })

  it('reports an undeclared bind on a page node', async () => {
    /** Findings for a page label binding `caption`. */
    const findings = await unknownPropFindings(
      { id: 'bound', part: 'label', bind: { caption: { store: 'copy', select: 'caption' } } },
      CLEAN
    )
    expect(findings.map((finding) => finding.address)).toEqual(['node:home/bound'])
    expect(findings[0]?.message).toContain('"caption"')
  })

  it('reports an undeclared prop on a fragment node', async () => {
    /** Findings for a fragment label that sets `tone`. */
    const findings = await unknownPropFindings(CLEAN, {
      id: 'inner',
      part: 'label',
      props: { text: 'Hi', tone: 'muted' }
    })
    expect(findings.map((finding) => finding.address)).toEqual(['fragment:boxed'])
    expect(findings[0]?.message).toContain('"tone"')
  })

  it('accepts a prop the used fragment declares and still reports one it does not', async () => {
    /** Fragment root reading the `caption` prop its host passes. */
    const inner = { id: 'inner', part: 'label', props: { text: { $prop: 'caption' } } }
    /** Findings for a page node that uses the fragment with its declared prop and a stray one. */
    const findings = await unknownPropFindings(
      { id: 'use', part: 'label', fragment: 'boxed', props: { caption: 'Hi', tone: 'muted' } },
      inner,
      { caption: 'string' }
    )
    expect(findings.map((finding) => finding.address)).toEqual(['node:home/use'])
    expect(findings[0]?.message).toContain('"tone"')
    expect(findings[0]?.message).not.toContain('"caption"')
  })
})
