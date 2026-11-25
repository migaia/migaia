import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { queryOverview } from '@migaia/part-host'
import { afterEach, describe, expect, it } from 'vitest'
import {
  emitStudioMetadata,
  generateStudioMetadata,
  STUDIO_METADATA_ROOT
} from '../src/codegen-studio.ts'

/** Temporary directories cleaned up after each test. */
const tempDirs: string[] = []

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('codegen-studio (apps/part-editor)', () => {
  it('emits and writes the self-hosted Studio metadata project with studio: true and zero errors', async () => {
    /** Emitted in-memory Studio output. */
    const emitted = await emitStudioMetadata({
      metadataRoot: STUDIO_METADATA_ROOT,
      outDir: 'src/generated',
      dev: false
    })
    expect(emitted.project.info.studio).toBe(true)
    expect(emitted.graph.problems).toEqual([])
    expect(emitted.findings.filter((f) => f.level === 'error')).toEqual([])

    /** Overview of Studio surfaces. */
    const overview = queryOverview(emitted.graph)
    expect([...overview.surfaces.pages].sort()).toEqual(['editor', 'presets'])

    /** Temporary directory proving disk write succeeds cleanly. */
    const tmpOut = mkdtempSync(join(tmpdir(), 'part-editor-studio-out-'))
    tempDirs.push(tmpOut)
    /** Disk emission result. */
    const written = await generateStudioMetadata({ outDir: tmpOut, dev: false })
    expect(written.written.length).toBeGreaterThan(0)
    expect(existsSync(join(tmpOut, 'app.tsx'))).toBe(true)
    expect(existsSync(join(tmpOut, 'wiring.ts'))).toBe(true)
    expect(existsSync(join(tmpOut, 'pages', 'editor.tsx'))).toBe(true)
    expect(existsSync(join(tmpOut, 'pages', 'presets.tsx'))).toBe(true)
  })
})
