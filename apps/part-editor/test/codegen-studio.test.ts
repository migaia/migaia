import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildGraph, checkProject, queryOverview, scanProject } from '@migaia/part-host'
import { reactTarget } from '@migaia/part-plugin-react'
import { afterEach, describe, expect, it } from 'vitest'

/** Canonical root directory of the self-hosted Studio metadata project. */
const STUDIO_METADATA_ROOT = resolve(fileURLToPath(new URL('../metadata', import.meta.url)))

/** Canonical path to the workspace `partom` CLI entry script. */
const PARTOM_CLI = resolve(
  fileURLToPath(new URL('../../../packages/partom-cli/src/cli.ts', import.meta.url))
)

/** Temporary directories cleaned up after each test. */
const tempDirs: string[] = []

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('shared partom codegen for self-hosted Studio (apps/part-editor)', () => {
  it('emits and writes the self-hosted Studio metadata project via shared partom with studio: true and zero errors', async () => {
    /** Scanned Studio metadata project. */
    const project = await scanProject(STUDIO_METADATA_ROOT)
    const graph = buildGraph(project)
    const findings = checkProject(project)
    const files = reactTarget.emit(project, graph, {
      outDir: resolve(STUDIO_METADATA_ROOT, '../src/generated'),
      dev: false
    })
    expect(project.info.studio).toBe(true)
    expect(graph.problems).toEqual([])
    expect(findings.filter((f) => f.level === 'error')).toEqual([])
    expect(files.size).toBeGreaterThan(0)

    /** Overview of Studio surfaces. */
    const overview = queryOverview(graph)
    expect([...overview.surfaces.pages].sort()).toEqual(['editor'])

    /** Temporary directory proving canonical `partom generate` disk write succeeds cleanly. */
    const tmpOut = mkdtempSync(join(tmpdir(), 'part-editor-studio-out-'))
    tempDirs.push(tmpOut)
    /** JSON output emitted by `partom generate`. */
    const stdout = execFileSync(
      'bun',
      [PARTOM_CLI, 'generate', '--project', STUDIO_METADATA_ROOT, '--out', tmpOut, '--prod'],
      { encoding: 'utf8' }
    )
    const parsed = JSON.parse(stdout) as {
      readonly ok: boolean
      readonly written: readonly string[]
    }
    expect(parsed.ok).toBe(true)
    expect(parsed.written.length).toBeGreaterThan(0)
    expect(existsSync(join(tmpOut, 'app.tsx'))).toBe(true)
    expect(existsSync(join(tmpOut, 'wiring.ts'))).toBe(true)
    expect(existsSync(join(tmpOut, 'pages', 'editor.tsx'))).toBe(true)
  })

  it('titles the editor tab with the brand in the UI language', async () => {
    /** Generated editor page; its head title must follow the UI language, as the console does. */
    const project = await scanProject(STUDIO_METADATA_ROOT)
    const files = reactTarget.emit(project, buildGraph(project), {
      outDir: resolve(STUDIO_METADATA_ROOT, '../src/generated'),
      dev: false
    })
    /** Source of the generated editor page. */
    const page = [...files].find(([path]) => path.endsWith('pages/editor.tsx'))?.[1] ?? ''
    // Emitted source is unformatted: match the head call loosely on quotes and spacing.
    expect(page).toMatch(/applyDocumentHead\(\{\s*"?title"?:\s*t\(["']studio:brand["']\)/)
  })
})
