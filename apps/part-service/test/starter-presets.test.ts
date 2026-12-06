/**
 * Every starter preset the catalog creates a project from must scan, build its graph and pass the
 * project check with no error, so a new project opens clean in the editor and its preview renders
 * the titles the starter sets.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { buildGraph, checkProject, scanProject } from '@migaia/part-host'
import { buildStarterTreeChanges } from '../src/project-starter.ts'

/** Temporary directories removed after each test. */
const temps: string[] = []

afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('starter presets', () => {
  it.each(['admin', 'landing', 'blank'])(
    'creates a %s project that checks clean',
    async (preset) => {
      /** Materialized project folder. */
      const root = mkdtempSync(join(tmpdir(), `starter-${preset}-`))
      temps.push(root)
      for (const change of buildStarterTreeChanges(
        { tenant: 'acme', workspace: 'ws', project: `${preset}-app` },
        'Starter',
        preset
      )) {
        mkdirSync(dirname(join(root, change.path)), { recursive: true })
        writeFileSync(join(root, change.path), change.bytes)
      }
      /** Scanned starter project. */
      const project = await scanProject(root)
      expect(buildGraph(project).problems).toEqual([])
      expect(
        checkProject(project)
          .filter((finding) => finding.level === 'error')
          .map((finding) => finding.message)
      ).toEqual([])
    }
  )
})
