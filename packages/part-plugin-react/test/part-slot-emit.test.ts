/**
 * A part node's named slots are generated as JSX props: the slotted node gets its own `Node_*`
 * component and is passed as `<slot>={<Node_x />}` to the part, not rendered among its children.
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

/** Source of a local container part with an optional slot list. */
function partSource(component: string, slots?: readonly string[]): string {
  /** Slot declaration text, empty when the part declares none. */
  const slotText = slots === undefined ? '' : `, slots: ${JSON.stringify(slots)}`
  return `import { definePart } from '@migaia/part-host'
export default definePart({ component: '${component}', container: true, props: {}, events: []${slotText} })
export function ${component}() { return null }
`
}

/** Generates a page whose `panel` fills its `trigger` slot; returns the page module source. */
async function generatePanelPage(dev: boolean): Promise<string> {
  /** Temporary project root. */
  const root = mkdtempSync(join(tmpdir(), 'part-slot-emit-'))
  tempDirs.push(root)
  putFile(root, 'part.project.json', JSON.stringify({ org: 'acme', project: 'ops' }))
  putFile(root, 'parts/panel/index.tsx', partSource('Panel', ['trigger']))
  putFile(root, 'parts/btn/index.tsx', partSource('Btn'))
  putFile(
    root,
    'pages/home.json',
    JSON.stringify({
      id: 'home',
      route: '/',
      root: {
        id: 'p1',
        part: 'panel',
        slots: { trigger: { id: 't1', part: 'btn' } },
        children: [{ id: 'c1', part: 'btn' }]
      }
    })
  )
  /** Scanned project. */
  const project = await scanProject(root)
  /** Output directory receiving generated React modules. */
  const outDir = join(root, '.generated')
  generate(project, buildGraph(project), { outDir, dev }, reactTarget)
  return readFileSync(join(outDir, 'pages', 'home.tsx'), 'utf8')
}

describe('part slot emission', () => {
  it('passes a slotted node as a prop of its part', async () => {
    for (const dev of [false, true]) {
      const source = await generatePanelPage(dev)
      expect(source, `dev=${dev}`).toContain('const Node_t1 =')
      expect(source, `dev=${dev}`).toMatch(/<Part_\w*panel\b[^>]*\btrigger=\{<Node_t1 \/>\}/)
      expect(source.match(/<Node_t1\b/g)?.length, `dev=${dev}`).toBe(1)
      expect(source, `dev=${dev}`).toContain('<Node_c1 />')
    }
  })
})
