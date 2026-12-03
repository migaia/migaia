/**
 * A node in a part's named slot is a page node like a child: its state styles are generated, the
 * checks inspect it, and the dev server finds it by id for the editor.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  checkProject,
  emitProjectNodeStylesCss,
  nodeStyleScopeClass,
  scanProject
} from '../src/index.ts'
import { findNode } from '../src/vite/http.ts'

/** Temp project root of the current test. */
let root = ''

/** Writes a project-relative file. */
function put(rel: string, text: string): void {
  mkdirSync(dirname(join(root, rel)), { recursive: true })
  writeFileSync(join(root, rel), text)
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

/** Writes `pages/home.json` whose `panel` holds `trigger` (merged into the slotted node). */
function writePage(trigger: Record<string, unknown>): void {
  put(
    'pages/home.json',
    JSON.stringify({
      id: 'home',
      route: '/',
      root: {
        id: 'p1',
        part: 'panel',
        slots: { trigger: { id: 't1', part: 'btn', ...trigger } }
      }
    })
  )
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'slotted-walks-'))
  put('part.project.json', JSON.stringify({ org: 'demo', project: 'src' }))
  put('parts/panel/index.tsx', partSource('Panel', ['trigger']))
  put('parts/btn/index.tsx', partSource('Btn'))
})

afterEach(() => {
  rmSync(root, { recursive: true, force: true })
})

describe('slotted nodes in page walks', () => {
  it('generates the state styles of a slotted node', async () => {
    writePage({ states: { hover: { style: { color: 'red' } } } })
    const css = emitProjectNodeStylesCss(await scanProject(root))
    expect(css).toContain(nodeStyleScopeClass('home', 't1'))
  })

  it('checks a slotted node', async () => {
    writePage({ aria: { labelledBy: 'missing-id' }, responsive: [] })
    const messages = checkProject(await scanProject(root)).map((f) => f.message)
    expect(messages.some((m) => m.includes('"t1"') && m.includes('missing-id'))).toBe(true)
    expect(messages.some((m) => m.includes('"t1"') && m.includes('responsive'))).toBe(true)
  })

  it('finds a slotted node by id', () => {
    const page = { id: 'p1', part: 'panel', slots: { trigger: { id: 't1', part: 'btn' } } }
    expect(findNode(page, 't1')).toEqual({ id: 't1', part: 'btn' })
  })
})
