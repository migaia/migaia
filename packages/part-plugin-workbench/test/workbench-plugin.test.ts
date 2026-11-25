import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { scanProject } from '@migaia/part-host'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it } from 'vitest'
import {
  initialWorkbenchSession,
  PartWorkbenchErrorCode,
  runWorkbenchCommand,
  WorkbenchAuditTable,
  WorkbenchCommandBar,
  WorkbenchLibraryBrowser,
  WorkbenchMemberList,
  WorkbenchReleasePipeline
} from '../src/index.ts'

/** Temporary project roots cleaned after each test. */
const tempDirs: string[] = []

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('@migaia/part-plugin-workbench', () => {
  it('discovers workbench:* parts via plugin.json and renders reusable components', async () => {
    /** Temporary project referencing the workspace workbench plugin. */
    const root = mkdtempSync(join(tmpdir(), 'tianshu-workbench-plugin-'))
    tempDirs.push(root)
    mkdirSync(join(root, 'pages'), { recursive: true })
    writeFileSync(
      join(root, 'part.config.ts'),
      `import { defineProjectConfig } from '@migaia/part-host'\nexport default defineProjectConfig({ plugins: ['workbench'] })\n`
    )
    writeFileSync(
      join(root, 'pages', 'home.json'),
      JSON.stringify({ id: 'home', root: { id: 'bar', part: 'workbench:command-bar' } })
    )
    /** Scanned project including workbench plugin parts. */
    const project = await scanProject(root)
    expect(project.units.has('part:workbench:command-bar')).toBe(true)
    expect(project.units.has('part:workbench:library-browser')).toBe(true)
    expect(project.units.has('part:workbench:audit-table')).toBe(true)
    expect(project.units.has('part:workbench:member-list')).toBe(true)
    expect(project.units.has('part:workbench:release-pipeline')).toBe(true)

    expect(
      renderToStaticMarkup(createElement(WorkbenchCommandBar, { tenant: 'acme', project: 'admin' }))
    ).toContain('tenant:acme')
    expect(
      renderToStaticMarkup(
        createElement(WorkbenchLibraryBrowser, {
          items: [{ id: 'shadcn:button', library: 'shadcn', title: 'Button' }]
        })
      )
    ).toContain('Button')
    expect(
      renderToStaticMarkup(
        createElement(WorkbenchAuditTable, {
          entries: [{ id: '1', actor: 'alice', action: 'publish', target: 'prod' }]
        })
      )
    ).toContain('publish')
    expect(
      renderToStaticMarkup(
        createElement(WorkbenchMemberList, {
          members: [{ id: 'u1', displayName: 'Alice', role: 'owner' }]
        })
      )
    ).toContain('Alice')
    expect(
      renderToStaticMarkup(
        createElement(WorkbenchReleasePipeline, {
          channels: [{ env: 'prod', buildId: 'b-42' }]
        })
      )
    ).toContain('b-42')
  })

  it('executes workbench commands and tags coded rejections', async () => {
    expect(initialWorkbenchSession.tenant).toBe('')
    /** Successful command call through stub fetch. */
    const ok = await runWorkbenchCommand<{ readonly count: number }>({
      command: 'org.listProjects',
      fetchImpl: (async () =>
        new Response(JSON.stringify({ ok: true, data: { count: 3 } }), {
          status: 200
        })) as typeof globalThis.fetch
    })
    expect(ok.ok).toBe(true)
    expect(ok.data.count).toBe(3)

    await expect(
      runWorkbenchCommand({
        command: 'org.createProject',
        fetchImpl: (async () =>
          new Response(JSON.stringify({ code: 'DENIED', message: 'forbidden' }), {
            status: 403
          })) as typeof globalThis.fetch
      })
    ).rejects.toMatchObject({ code: PartWorkbenchErrorCode.commandRejected })
  })
})
