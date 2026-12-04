/**
 * Every `shadcn` part is an escape leaf under `partom check --strict`: it declares why metadata
 * cannot express it, composes nothing, keeps no business state, runs no side effect, stays small,
 * renders no literal text, and declares its events and prop examples. Every part also has a test in
 * this package that names it.
 */
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { checkEscapeLeaves, scanProject, type IFinding, type IProject } from '@migaia/part-host'

/** Plugin under test, as a project names it in `plugins`. */
const PLUGIN = 'shadcn'

/** This package's test folder. */
const TEST_DIR = import.meta.dirname

/** Temporary project that enables only this plugin. */
let root = ''

/** Scanned project. */
let project: IProject

beforeAll(async () => {
  root = mkdtempSync(join(tmpdir(), 'escape-leaves-'))
  writeFileSync(join(root, 'part.project.json'), JSON.stringify({ org: 'acme', project: 'leaves' }))
  writeFileSync(
    join(root, 'part.config.ts'),
    `import { defineProjectConfig } from '@migaia/part-host'\nexport default defineProjectConfig({ plugins: ['${PLUGIN}'] })\n`
  )
  project = await scanProject(root)
})

afterAll(() => {
  if (root !== '') rmSync(root, { recursive: true, force: true })
})

/** Text of every test file of this package except this one. */
function testTexts(): string {
  return readdirSync(TEST_DIR, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .filter((entry) => /\.tsx?$/.test(entry.name) && !entry.name.includes('escape-leaves.'))
    .map((entry) => readFileSync(resolve(entry.parentPath, entry.name), 'utf8'))
    .join('\n')
}

describe(`${PLUGIN} escape leaves`, () => {
  it('reports no escape-leaf finding', () => {
    /** Findings on this plugin's parts and fragments. */
    const findings: IFinding[] = []
    checkEscapeLeaves(project, findings)
    expect(
      findings
        .filter((finding) => finding.address?.includes(`:${PLUGIN}:`) === true)
        .map((finding) => finding.message)
    ).toEqual([])
  })

  it('has a test naming every part', () => {
    /** Test sources of the package. */
    const texts = testTexts()
    /** Parts no test names by id or component. */
    const untested: string[] = []
    for (const unit of project.units.values()) {
      if (unit.kind !== 'part' || !unit.id.startsWith(`${PLUGIN}:`) || unit.config.kind !== 'part')
        continue
      if (!texts.includes(`'${unit.id}'`) && !texts.includes(unit.config.component))
        untested.push(unit.id)
    }
    expect(untested).toEqual([])
  })
})
