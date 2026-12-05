/**
 * A node's bound props get body locals of their own: a prop named like a local the generator adds
 * (the dev preview state, the translator) still yields a page module where every node component
 * declares each local once, so the dev page parses.
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { buildGraph, generate, scanProject } from '@migaia/part-host'
import { reactTarget } from '../src/index.ts'

/** Temporary project directories removed after each test. */
const tempDirs: string[] = []

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** Writes UTF-8 `text` at project-relative `relPath`, creating parent directories. */
function putFile(root: string, relPath: string, text: string): void {
  /** Absolute file path inside `root`. */
  const fullPath = join(root, relPath)
  mkdirSync(dirname(fullPath), { recursive: true })
  writeFileSync(fullPath, text, 'utf8')
}

/** Generates a page whose node binds props `previewState` and `t`; returns the page source. */
async function generateBoundPage(dev: boolean): Promise<string> {
  /** Temporary project root. */
  const root = mkdtempSync(join(tmpdir(), 'part-bind-locals-'))
  tempDirs.push(root)
  putFile(root, 'part.project.json', JSON.stringify({ org: 'acme', project: 'ops' }))
  putFile(
    root,
    'stores/ui.ts',
    `import { defineStore } from '@migaia/part-host'
export const initial = { previewState: 'idle', t: 'x' }
export default defineStore({ initial: 'initial' })
`
  )
  putFile(
    root,
    'parts/btn/index.tsx',
    `import { definePart } from '@migaia/part-host'
export default definePart({ component: 'Btn', props: { previewState: 'string', t: 'string', label: 'string' } })
export function Btn() { return null }
`
  )
  putFile(
    root,
    'pages/home.json',
    JSON.stringify({
      id: 'home',
      route: '/',
      root: {
        id: 'b1',
        part: 'btn',
        props: { label: { $t: 'title' } },
        bind: {
          previewState: { store: 'ui', select: 'previewState' },
          t: { store: 'ui', select: 't' }
        }
      }
    })
  )
  putFile(
    root,
    'messages/common.ts',
    `import { defineMessages } from '@migaia/part-host'
export const catalogs = { en: { title: 'Home' } }
export default defineMessages({ catalogs: 'catalogs' })
`
  )
  /** Scanned project. */
  const project = await scanProject(root)
  /** Output directory receiving generated React modules. */
  const outDir = join(root, '.generated')
  generate(project, buildGraph(project), { outDir, dev }, reactTarget)
  return readFileSync(join(outDir, 'pages', 'home.tsx'), 'utf8')
}

/** Body locals each function of `source` declares more than once, as `<function>: <name>`. */
function duplicateLocals(source: string): readonly string[] {
  /** Duplicates found. */
  const found: string[] = []
  for (const body of source.split(/\n(?=(?:export )?function )/)) {
    /** Name of this function. */
    const name = /function (\w+)/.exec(body)?.[1] ?? '?'
    /** Locals seen in this body. */
    const seen = new Set<string>()
    for (const match of body.matchAll(/^ {2}const (\w+) =/gm)) {
      if (seen.has(match[1] ?? '')) found.push(`${name}: ${match[1]}`)
      seen.add(match[1] ?? '')
    }
  }
  return found
}

describe('bound prop locals', () => {
  it.each([true, false])('declares each local once per node (dev %s)', async (dev) => {
    /** Generated page module. */
    const source = await generateBoundPage(dev)
    expect(source).toContain('previewState={')
    expect(duplicateLocals(source)).toEqual([])
  })
})
