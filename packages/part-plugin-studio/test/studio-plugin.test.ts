import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { scanProject } from '@migaia/part-host'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it } from 'vitest'
import {
  DraftWriter,
  EditHistory,
  printJson5,
  StudioCanvas,
  StudioCodeBlock,
  StudioOutline,
  StudioStatusBadge
} from '../src/index.ts'

/** Temporary project roots cleaned after each test. */
const tempDirs: string[] = []

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('@migaia/part-plugin-studio', () => {
  it('discovers studio:* parts via plugin.json and renders reusable components', async () => {
    /** Temporary project root referencing the workspace studio plugin. */
    const root = mkdtempSync(join(tmpdir(), 'tianshu-studio-plugin-'))
    tempDirs.push(root)
    mkdirSync(join(root, 'pages'), { recursive: true })
    writeFileSync(
      join(root, 'part.config.ts'),
      `import { defineProjectConfig } from '@migaia/part-host'\nexport default defineProjectConfig({ plugins: ['studio'] })\n`
    )
    writeFileSync(
      join(root, 'pages', 'editor.json'),
      JSON.stringify({ id: 'editor', root: { id: 'c', part: 'studio:canvas' } })
    )
    /** Scanned project including studio plugin parts. */
    const project = await scanProject(root)
    expect(project.units.has('part:studio:canvas')).toBe(true)
    expect(project.units.has('part:studio:outline')).toBe(true)
    expect(project.units.has('part:studio:code-block')).toBe(true)
    expect(project.units.has('part:studio:status-badge')).toBe(true)

    expect(renderToStaticMarkup(createElement(StudioCanvas, { targetUrl: '/preview' }))).toContain(
      '/preview'
    )
    expect(
      renderToStaticMarkup(
        createElement(StudioOutline, {
          root: { id: 'root', part: 'card', children: [{ id: 'child', part: 'button' }] },
          selectedNodeId: 'child'
        })
      )
    ).toContain('child')
    expect(
      renderToStaticMarkup(createElement(StudioCodeBlock, { title: 'app.tsx', code: 'export {}' }))
    ).toContain('app.tsx')
    expect(
      renderToStaticMarkup(createElement(StudioStatusBadge, { status: 'writing', detail: '12ms' }))
    ).toContain('writing: 12ms')
  })

  it('supports DraftWriter coalescing, EditHistory ring undo/redo, and JSON5 printing', async () => {
    /** Recorded statuses emitted by DraftWriter. */
    const statuses: string[] = []
    /** Submitted payloads captured by stub fetch. */
    const sent: string[] = []
    /** Writer configured with stub fetch implementation. */
    const writer = new DraftWriter<{ readonly id: string; readonly rev: number }>({
      debounceMs: 0,
      urlFor: (d) => `/__part/page/${d.id}`,
      onStatus: (s) => statuses.push(s.phase),
      onWritten: () => {},
      fetchImpl: (async (_url, init) => {
        sent.push(String(init?.body ?? ''))
        return new Response(JSON.stringify({ ok: true }), { status: 200 })
      }) as typeof globalThis.fetch
    })
    await writer.flush({ id: 'editor', rev: 1 })
    expect(sent).toEqual([JSON.stringify({ id: 'editor', rev: 1 })])
    expect(statuses).toEqual(['writing', 'idle'])

    /** History buffer verifying undo/redo semantics. */
    const history = new EditHistory<number>(2)
    history.push({ blueprintId: 'p', before: 0, after: 1 })
    history.push({ blueprintId: 'p', before: 1, after: 2 })
    expect(history.undo()?.before).toBe(1)
    expect(history.redo()?.after).toBe(2)

    expect(printJson5({ name: 'tianshu', count: 1 })).toContain("name: 'tianshu'")
  })
})
