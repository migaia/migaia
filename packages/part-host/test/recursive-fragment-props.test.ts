/**
 * A recursive fragment renders through one shared wrapper component, so it never receives host
 * props: a `{ $prop }` inside it would silently fall back to its default. The project check
 * therefore rejects a recursive fragment that declares props, at the fragment's address, and
 * accepts one that declares none.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { checkProject, scanProject, type IProject } from '../src/index.ts'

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

/** Scans a project with a `box` part and a recursive `outline` fragment declaring `props`. */
async function projectWithOutline(props: Record<string, string> | undefined): Promise<IProject> {
  /** Project folder. */
  const root = mkdtempSync(join(tmpdir(), 'recursive-fragment-props-'))
  temps.push(root)
  put(root, 'part.project.json', JSON.stringify({ org: 'acme', project: 'rfp' }))
  put(
    root,
    'parts/box/index.tsx',
    `import { definePart } from '@migaia/part-host'\nexport default definePart({ component: 'Box', props: { tone: 'string' }, events: [], container: true })\nexport function Box(props: any) { return props.children ?? null }\n`
  )
  put(
    root,
    'fragments/outline.json',
    JSON.stringify({
      id: 'outline',
      recursive: true,
      ...(props === undefined ? {} : { props }),
      root: {
        id: 'outline-item',
        part: 'box',
        children: [
          {
            id: 'outline-children',
            part: 'box',
            template: { rows: { $item: 'children' }, itemKey: 'id' },
            children: [{ id: 'outline-sub', part: '', fragment: 'outline' }]
          }
        ]
      }
    })
  )
  return scanProject(root)
}

/** Error codes addressed to the outline fragment. */
function outlineErrors(project: IProject): (string | undefined)[] {
  return checkProject(project)
    .filter((finding) => finding.level === 'error' && finding.address === 'fragment:outline')
    .map((finding) => finding.code)
}

describe('recursive fragment props', () => {
  it('rejects a recursive fragment that declares props', async () => {
    expect(outlineErrors(await projectWithOutline({ tone: 'string' }))).toEqual([
      'RECURSIVE_FRAGMENT_PROPS'
    ])
  })

  it('accepts a recursive fragment without props', async () => {
    expect(outlineErrors(await projectWithOutline(undefined))).toEqual([])
  })
})
