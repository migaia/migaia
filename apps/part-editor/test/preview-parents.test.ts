/**
 * The single-part preview mounts a part inside the ancestors its `editor.preview.parents` names,
 * outermost first and with their props, so a part that needs a parent context (a dialog title
 * inside a dialog) renders in the catalog instead of throwing.
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { scanProject } from '@migaia/part-host'
import { writePreviewRuntimeEntries } from '../src/catalog-workspace-preview.ts'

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

/** Writes a part with `component`, `container` and an `editor` literal under `parts/<name>`. */
function putPart(root: string, name: string, component: string, editor: string): void {
  put(
    root,
    `parts/${name}/index.tsx`,
    `import { definePart } from '@migaia/part-host'\nexport default definePart({ component: '${component}', props: { open: 'boolean', text: 'string' }, events: [], container: true, editor: ${editor} })\nexport function ${component}(props: any) { return props.children ?? null }\n`
  )
}

describe('single-part preview parents', () => {
  it('wraps the part in its declared ancestors, outermost first, with their props', async () => {
    /** Project folder. */
    const root = mkdtempSync(join(tmpdir(), 'editor-preview-parents-'))
    temps.push(root)
    put(root, 'part.project.json', JSON.stringify({ org: 'acme', project: 'pp' }))
    putPart(root, 'shell', 'Shell', `{ examples: [{ open: true }] }`)
    putPart(root, 'panel', 'Panel', `{ examples: [{ text: 'p' }] }`)
    putPart(
      root,
      'title',
      'Title',
      `{ examples: [{ text: 'T' }], preview: { parents: [{ part: 'shell', props: { open: true } }, { part: 'panel' }] } }`
    )
    /** Generated preview registry source. */
    const out = join(root, 'out')
    writePreviewRuntimeEntries(await scanProject(root), out)
    /** Generated `_preview_parts.tsx`. */
    const source = readFileSync(join(out, '_preview_parts.tsx'), 'utf8')
    /** Generated import alias of each component. */
    const alias = new Map(
      [...source.matchAll(/import \{ (\w+) as (PartComp_\d+) \}/g)].map((m) => [m[1], m[2]])
    )
    /** Registry entry of the title part. */
    const entry = source.split('\n').find((line) => line.includes('"title":')) ?? ''
    expect(entry).toContain(
      `parents: [{ Component: ${alias.get('Shell')}, props: {"open":true} }, { Component: ${alias.get('Panel')}, props: {} }]`
    )
    expect(source).toContain('wrapPreviewParents(spec.parents')
  })

  it('wraps the part in an ancestor the registry itself leaves out', async () => {
    /** Project folder. */
    const root = mkdtempSync(join(tmpdir(), 'editor-preview-parents-'))
    temps.push(root)
    put(root, 'part.project.json', JSON.stringify({ org: 'acme', project: 'pp' }))
    put(
      root,
      'parts/frame/index.tsx',
      `import { definePart } from '@migaia/part-host'\nexport default definePart({ component: 'Frame', role: 'cell', props: {}, events: [], container: true })\nexport function Frame(props: any) { return props.children ?? null }\n`
    )
    putPart(
      root,
      'title',
      'Title',
      `{ examples: [{ text: 'T' }], preview: { parents: [{ part: 'frame' }] } }`
    )
    /** Generated preview registry source. */
    const out = join(root, 'out')
    writePreviewRuntimeEntries(await scanProject(root), out)
    /** Generated `_preview_parts.tsx`. */
    const source = readFileSync(join(out, '_preview_parts.tsx'), 'utf8')
    /** Generated import alias of the frame component. */
    const frameAlias = /import \{ Frame as (\w+) \}/.exec(source)?.[1]
    expect(frameAlias).toBeDefined()
    /** Registry entry of the title part. */
    const entry = source.split('\n').find((line) => line.includes('"title":')) ?? ''
    expect(entry).toContain(`parents: [{ Component: ${frameAlias}, props: {} }]`)
    expect(source).not.toContain('"frame":')
  })
})
