/**
 * A model field declares one of the field types the form runtime understands. A type outside that
 * set (for example `enum`, which the runtime has no control or validation for) is reported by the
 * project check with `MODEL_FIELD_TYPE_UNKNOWN`, naming the supported types, instead of being
 * accepted and then silently dropped when a form is generated.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { checkProject, scanProject } from '../src/index.ts'

/** Temporary project roots removed after each test. */
const roots: string[] = []

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

/** Project with one model whose `plan` field has type `type`. */
function project(type: string): string {
  /** Project root. */
  const root = mkdtempSync(join(tmpdir(), 'model-field-type-'))
  roots.push(root)
  /** Files by relative path. */
  const files: Record<string, string> = {
    'part.project.json': JSON.stringify({ org: 'acme', project: 'shop' }),
    'models/signup.ts': `import { defineModel } from '@migaia/part-host'
export default defineModel({ fields: { email: { type: 'string' }, plan: { type: '${type}' } } })
`
  }
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true })
    writeFileSync(join(root, rel), text)
  }
  return root
}

/** Check messages carrying `MODEL_FIELD_TYPE_UNKNOWN`. */
async function typeFindings(type: string): Promise<string[]> {
  /** All findings of the project. */
  const findings = checkProject(await scanProject(project(type)))
  /** Matching messages. */
  const out: string[] = []
  for (const finding of findings)
    if (finding.message.includes('MODEL_FIELD_TYPE_UNKNOWN')) out.push(finding.message)
  return out
}

describe('model field type', () => {
  it('reports a type the form runtime does not support, naming the supported ones', async () => {
    /** Findings of an `enum` field. */
    const findings = await typeFindings('enum')
    expect(findings).toHaveLength(1)
    expect(findings[0]).toContain('plan')
    expect(findings[0]).toContain('boolean')
  })

  it('accepts a supported type', async () => {
    expect(await typeFindings('boolean')).toEqual([])
  })
})
