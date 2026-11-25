import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { queryOverview } from '@migaia/part-host'
import { afterEach, describe, expect, it } from 'vitest'
import {
  createStudioPartHost,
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
  it('registers studio:*, layout:*, shadcn:*, chart:*, graphics:*, and router:* units in Studio PartHost', async () => {
    /** Studio PartHost instance. */
    const host = await createStudioPartHost()
    try {
      /** Registered definition ids. */
      const ids = new Set(host.definitions().map((d) => d.id))
      expect(ids.has('studio:canvas')).toBe(true)
      expect(ids.has('studio:outline')).toBe(true)
      expect(ids.has('studio:inspector-props')).toBe(true)
      expect(ids.has('layout:split')).toBe(true)
      expect(ids.has('layout:free-canvas')).toBe(true)
      expect(ids.has('shadcn:card')).toBe(true)
      expect(ids.has('chart:echarts')).toBe(true)
      expect(ids.has('chart:lightweight')).toBe(true)
      expect(ids.has('chart:vega')).toBe(true)
      expect(ids.has('chart:recharts')).toBe(true)
      expect(ids.has('graphics:shader')).toBe(true)
      expect(ids.has('graphics:scene')).toBe(true)
      expect(ids.has('router:link')).toBe(true)
      expect(ids.has('router:outlet')).toBe(true)
    } finally {
      await host.dispose()
    }
  })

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
    expect(overview.surfaces.pages).toEqual(['studio-palette', 'studio-workbench'])

    /** Temporary directory proving disk write succeeds cleanly. */
    const tmpOut = mkdtempSync(join(tmpdir(), 'part-editor-studio-out-'))
    tempDirs.push(tmpOut)
    /** Disk emission result. */
    const written = await generateStudioMetadata({ outDir: tmpOut, dev: false })
    expect(written.written.length).toBeGreaterThan(0)
    expect(existsSync(join(tmpOut, 'app.tsx'))).toBe(true)
    expect(existsSync(join(tmpOut, 'wiring.ts'))).toBe(true)
    expect(existsSync(join(tmpOut, 'pages', 'studio-workbench.tsx'))).toBe(true)
  })
})
