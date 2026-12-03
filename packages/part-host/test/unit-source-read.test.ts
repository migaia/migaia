/**
 * The inline behaviour editor reads one unit: its project-relative path, its whole source, the
 * generated context type of that unit (the stores and resources it may use) and the VS Code link to
 * its `run` line. The context type comes from the same generator as
 * `.generated/project-types.d.ts`.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  generateProjectTypes,
  readUnitSource,
  scanProject,
  unitContextType,
  unitSourceAnswer
} from '../src/index.ts'

/** Temp project root of the current test. */
let root = ''

/** Source of the effect under test. */
const EFFECT = `import { defineEffect } from '@migaia/part-host'

export default defineEffect({ run: 'load', writes: ['orders'], resources: ['order-list'] })

/** Loads. */
export async function load() {
  return 1
}
`

/** Writes a project-relative file. */
function put(rel: string, text: string): void {
  mkdirSync(dirname(join(root, rel)), { recursive: true })
  writeFileSync(join(root, rel), text)
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'unit-source-read-'))
  put('part.project.json', JSON.stringify({ org: 'demo', project: 'src' }))
  put('effects/load.ts', EFFECT)
  put(
    'stores/orders.ts',
    `import { defineStore } from '@migaia/part-host'

export const initial = { items: [] as string[] }

export default defineStore({ initial: 'initial' })
`
  )
  put(
    'resources/order-list.ts',
    `import { defineResource } from '@migaia/part-host'

export default defineResource({ operations: { list: 'list' } })

/** Lists. */
export async function list() {
  return []
}
`
  )
})

afterEach(() => {
  rmSync(root, { recursive: true, force: true })
})

describe('readUnitSource', () => {
  it('returns the path, the source, the context type and the run line link of an effect', async () => {
    const project = await scanProject(root)
    const read = readUnitSource(root, project, 'effect', 'load')
    expect(read.path).toBe('effects/load.ts')
    expect(read.source).toBe(EFFECT)
    expect(read.types).toContain('"orders"')
    expect(read.types).toContain('"order-list"')
    expect(read.sourceUrl).toMatch(/^vscode:\/\/file\/.+effects\/load\.ts:6$/)
  })

  it('throws EDIT_TARGET_NOT_FOUND for a unit the project does not have', async () => {
    const project = await scanProject(root)
    expect(() => readUnitSource(root, project, 'effect', 'missing')).toThrow(
      expect.objectContaining({ code: 'EDIT_TARGET_NOT_FOUND' })
    )
  })
})

describe('unitSourceAnswer', () => {
  it('answers 200 with ok and the read for a known unit', async () => {
    const project = await scanProject(root)
    /** Answer every dev server sends for `GET /__part/unit-source`. */
    const answer = unitSourceAnswer(root, project, 'effect', 'load')
    expect(answer.status).toBe(200)
    expect(answer.body).toEqual({ ok: true, ...readUnitSource(root, project, 'effect', 'load') })
  })

  it('answers a coded 404 for a unit the project does not have', async () => {
    const project = await scanProject(root)
    /** Answer for a missing unit. */
    const answer = unitSourceAnswer(root, project, 'effect', 'missing')
    expect(answer.status).toBe(404)
    expect(answer.body).toMatchObject({ ok: false, code: 'EDIT_TARGET_NOT_FOUND' })
    expect(String(answer.body.error)).toContain('missing')
  })
})

describe('unitContextType', () => {
  it('is the entry the project types file declares for the unit', async () => {
    const project = await scanProject(root)
    /** Context type of the effect. */
    const type = unitContextType(project, 'effect', 'load')
    expect(type.length).toBeGreaterThan(0)
    expect(generateProjectTypes(project)).toContain(type)
  })
})
