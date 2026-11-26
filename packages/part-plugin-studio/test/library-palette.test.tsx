import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { IPage, IUnit } from '@migaia/part-host'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it } from 'vitest'
import {
  applyDropInsert,
  buildPaletteGroups,
  diffLibraryUpgrade,
  LibraryLockController,
  StudioLibraryPalette,
  type ILibraryLockFile
} from '../src/runtime-entry.ts'

/** Temporary directories cleaned up after each test case. */
const tempDirs: string[] = []

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** Creates a synthetic part unit metadata entry for palette grouping tests. */
function makePartUnit(params: {
  readonly id: string
  readonly localId: string
  readonly origin: 'project' | 'library' | 'plugin'
  readonly source?: string
  readonly version?: string
}): IUnit {
  return {
    kind: 'part',
    id: params.id,
    localId: params.localId,
    origin: params.origin,
    source: params.source,
    version: params.version,
    file: `/virtual/${params.id}.tsx`,
    path: `parts/${params.localId}/index.tsx`,
    config: { kind: 'part', component: 'Part', props: {}, events: [] },
    exports: new Set(['Part']),
    runtimeImports: []
  }
}

describe('Four-scope library component palette, read-only library drops, and lockfile upgrade undo', () => {
  it('groups parts into project/workspace/tenant/platform and allows dropping read-only library parts', () => {
    /** Part units spanning all 4 scopes. */
    const units: readonly IUnit[] = [
      makePartUnit({ id: 'order-card', localId: 'order-card', origin: 'project' }),
      makePartUnit({
        id: 'acme-ui:kpi-tile',
        localId: 'kpi-tile',
        origin: 'library',
        source: 'acme-ui',
        version: '1.0.0'
      }),
      makePartUnit({
        id: 'corp-kit:approval-bar',
        localId: 'approval-bar',
        origin: 'library',
        source: 'corp-kit',
        version: '2.1.0'
      }),
      makePartUnit({
        id: 'shadcn:button',
        localId: 'button',
        origin: 'plugin',
        source: 'shadcn'
      })
    ]

    /** 4-scope palette grouping. */
    const groups = buildPaletteGroups(units, { 'acme-ui': 'workspace', 'corp-kit': 'tenant' })
    expect(groups.project.map((p) => p.id)).toEqual(['order-card'])
    expect(groups.workspace.map((p) => p.id)).toEqual(['acme-ui:kpi-tile'])
    expect(groups.tenant.map((p) => p.id)).toEqual(['corp-kit:approval-bar'])
    expect(groups.platform.map((p) => p.id)).toEqual(['shadcn:button'])

    // Project part is editable; workspace library part is read-only with Open-in-Library link
    expect(groups.project[0].readOnly).toBe(false)
    expect(groups.workspace[0].readOnly).toBe(true)
    expect(groups.workspace[0].openInLibrary).toBe('acme-ui')

    // Dropping a read-only workspace library part onto the canvas succeeds
    const page: IPage = {
      id: 'home',
      path: 'pages/home.json',
      root: { id: 'root', part: 'layout:stack', children: [] }
    }
    const dropped = applyDropInsert(
      page,
      { parentId: 'root', index: 0, node: { id: 'kpi-1', part: groups.workspace[0].id } },
      { container: true }
    )
    expect(dropped.root.children?.[0].part).toBe('acme-ui:kpi-tile')

    /** Rendered palette markup showing all 4 scope sections and read-only badge. */
    const html = renderToStaticMarkup(<StudioLibraryPalette groups={groups} />)
    expect(html).toContain('data-palette-scope="project"')
    expect(html).toContain('data-palette-scope="workspace"')
    expect(html).toContain('data-palette-scope="tenant"')
    expect(html).toContain('data-palette-scope="platform"')
    expect(html).toContain('data-palette-part="acme-ui:kpi-tile" data-palette-readonly="true"')
  })

  it('diffs newer library revision, rewrites part.libs.lock.json on confirm, and restores on undo', () => {
    /** Temporary project root hosting `part.libs.lock.json`. */
    const root = mkdtempSync(join(tmpdir(), 'studio-lib-lock-'))
    tempDirs.push(root)
    /** Lock file path on disk. */
    const lockFile = join(root, 'part.libs.lock.json')
    /** Initial lockfile pinning `acme-ui` at rev 1.0.0. */
    const initialLock: ILibraryLockFile = {
      libraries: {
        'acme-ui': { id: 'acme-ui', scope: 'workspace', rev: '1.0.0', parts: ['kpi-tile'] }
      }
    }
    writeFileSync(lockFile, `${JSON.stringify(initialLock, null, 2)}\n`, 'utf8')

    /** Diff against incoming revision 1.1.0 adding `metric-sparkline`. */
    const diff = diffLibraryUpgrade(initialLock.libraries['acme-ui'], {
      rev: '1.1.0',
      parts: ['kpi-tile', 'metric-sparkline']
    })
    expect(diff.changed).toBe(true)
    expect(diff.currentRev).toBe('1.0.0')
    expect(diff.nextRev).toBe('1.1.0')
    expect(diff.addedParts).toEqual(['metric-sparkline'])

    /** Palette HTML displaying the pending upgrade banner. */
    const html = renderToStaticMarkup(
      <StudioLibraryPalette
        groups={{ project: [], workspace: [], tenant: [], platform: [] }}
        upgrades={[diff]}
      />
    )
    expect(html).toContain('data-upgrade-library="acme-ui"')
    expect(html).toContain('data-upgrade-from="1.0.0"')
    expect(html).toContain('data-upgrade-to="1.1.0"')

    /** Stateful lockfile controller confirming upgrade and persisting to disk. */
    const controller = new LibraryLockController(initialLock)
    const upgraded = controller.upgrade('acme-ui', '1.1.0', ['kpi-tile', 'metric-sparkline'])
    writeFileSync(lockFile, `${JSON.stringify(upgraded, null, 2)}\n`, 'utf8')
    expect(
      (JSON.parse(readFileSync(lockFile, 'utf8')) as ILibraryLockFile).libraries['acme-ui'].rev
    ).toBe('1.1.0')

    // Undo restores rev 1.0.0 cleanly and rewrites lockfile back
    const reverted = controller.undo()
    expect(reverted?.libraries['acme-ui'].rev).toBe('1.0.0')
    writeFileSync(lockFile, `${JSON.stringify(reverted, null, 2)}\n`, 'utf8')
    expect(
      (JSON.parse(readFileSync(lockFile, 'utf8')) as ILibraryLockFile).libraries['acme-ui'].rev
    ).toBe('1.0.0')
  })
})
