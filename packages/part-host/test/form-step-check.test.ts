/**
 * The `validateForm` step names the form fields it validates. An empty list would validate nothing
 * and let a wizard advance unchecked, so the graph reports it with `FORM_STEP_INVALID`, the same
 * way it reports other malformed steps; a step naming fields, and a `setField` step naming its
 * field, pass.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { buildGraph, scanProject } from '../src/index.ts'

/** Temporary project roots removed after each test. */
const roots: string[] = []

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

/** Project whose button inside a form runs `steps` when pressed. */
function project(steps: readonly unknown[]): string {
  /** Project root. */
  const root = mkdtempSync(join(tmpdir(), 'form-step-'))
  roots.push(root)
  /** Files by relative path. */
  const files: Record<string, string> = {
    'part.project.json': JSON.stringify({ org: 'acme', project: 'shop' }),
    'models/project.ts': `import { defineModel } from '@migaia/part-host'
export default defineModel({ fields: { title: { type: 'string', required: true } } })
`,
    'parts/button/index.tsx': `import { definePart } from '@migaia/part-host'
export default definePart({ component: 'Button', props: {}, events: ['press'], container: true })
export function Button() { return null }
`,
    'pages/home.json': JSON.stringify({
      id: 'home',
      route: '/',
      root: {
        id: 'form',
        part: 'button',
        form: { model: 'project' },
        children: [{ id: 'next', part: 'button', on: { press: { steps } } }]
      }
    })
  }
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true })
    writeFileSync(join(root, rel), text)
  }
  return root
}

/** Graph problems carrying `FORM_STEP_INVALID`. */
async function formStepProblems(steps: readonly unknown[]): Promise<string[]> {
  /** All graph problems. */
  const problems = buildGraph(await scanProject(project(steps))).problems
  /** Matching problems. */
  const out: string[] = []
  for (const problem of problems) if (problem.includes('FORM_STEP_INVALID')) out.push(problem)
  return out
}

describe('form field steps', () => {
  it('reports a validateForm step with no fields, naming the step in words', async () => {
    /** Problems of the empty step. */
    const problems = await formStepProblems([{ validateForm: [] }])
    expect(problems).toHaveLength(1)
    expect(problems[0]).toContain('validateForm')
    expect(problems[0]).toContain('next')
  })

  it('reports an empty validateForm nested in a then branch', async () => {
    expect(
      // oxlint-disable-next-line unicorn/no-thenable -- `then` is the step-chain key of the page contract, never awaited.
      await formStepProblems([{ submitForm: true, then: [{ validateForm: [] }] }])
    ).toHaveLength(1)
  })

  it('accepts validateForm naming fields and setField naming its field', async () => {
    expect(
      await formStepProblems([
        { validateForm: ['title'] },
        { setField: { field: 'title', value: { $event: true }, onlyIfPristine: true } }
      ])
    ).toEqual([])
  })
})
