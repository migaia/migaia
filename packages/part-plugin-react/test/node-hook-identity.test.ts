/**
 * In a dev build a node component is declared under a name that carries the order of the hooks it
 * calls. React Fast Refresh keys a component by the name it is declared under, so an edit that adds
 * or removes a hook of a node (a text that starts using the translator, a prop bound to a store)
 * mounts the node anew instead of running the new hooks over the old ones, while an edit that only
 * changes a literal keeps the name and the node's local state. The node stays reachable under its
 * plain name, and a production build declares the plain name only.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { buildGraph, generate, scanProject } from '@migaia/part-host'
import { reactTarget } from '../src/index.ts'
import { cleanupTemps, makeTempProject, writeFile } from './helpers/browser-harness.ts'

/** Temporary project directories removed after each test. */
const temps: string[] = []

afterEach(() => {
  cleanupTemps(temps)
})

/** Generated `pages/home.tsx` of a project whose `t1` text node has `text`. */
async function pageSource(text: unknown, dev: boolean): Promise<string> {
  const root = makeTempProject(temps, 'part-node-hook-identity-')
  writeFile(root, 'part.project.json', JSON.stringify({ org: 'demo', project: 'hook-identity' }))
  writeFile(
    root,
    'messages/common.ts',
    `import { defineMessages } from '@migaia/part-host'
export const catalogs = { en: { hello: 'Hello' }, zh: { hello: '你好' } }
export default defineMessages({ defaultLocale: 'en', catalogs: 'catalogs' })
`
  )
  writeFile(
    root,
    'parts/label.tsx',
    `import { definePart } from '@migaia/part-host'
export function Label({ text }: { text?: string }) { return <span>{text}</span> }
export default definePart({ component: 'Label', props: { text: { type: 'string' } }, events: [] })
`
  )
  writeFile(
    root,
    'pages/home.json',
    JSON.stringify({ id: 'home', route: '/', root: { id: 't1', part: 'label', props: { text } } })
  )
  const project = await scanProject(root)
  const outDir = join(root, '.gen')
  generate(project, buildGraph(project), { outDir, dev }, reactTarget)
  return readFileSync(join(outDir, 'pages', 'home.tsx'), 'utf8')
}

/** Name the `t1` node component is declared under in `source`. */
function declaredName(source: string): string | undefined {
  return /const (Node_t1\w*) = memo\(/.exec(source)?.[1]
}

describe('node component identity across hook changes', () => {
  it('declares a dev node under a name that follows its hooks', async () => {
    /** Literal text: no translator hook. */
    const plain = await pageSource('Hi', true)
    /** Another literal: same hooks. */
    const other = await pageSource('Hey', true)
    /** Message text: the translator hook is added. */
    const translated = await pageSource({ $t: 'hello' }, true)
    expect(declaredName(plain)).toMatch(/^Node_t1_h\w+$/)
    expect(declaredName(other)).toBe(declaredName(plain))
    expect(declaredName(translated)).toMatch(/^Node_t1_h\w+$/)
    expect(declaredName(translated)).not.toBe(declaredName(plain))
    expect(plain).toContain(`const Node_t1 = ${declaredName(plain) ?? ''}`)
  })

  it('declares a production node under its plain name', async () => {
    expect(declaredName(await pageSource({ $t: 'hello' }, false))).toBe('Node_t1')
  })
})
