/**
 * A model field declares one of the field types the form runtime understands. A type outside that
 * set (for example `color`, which the runtime has no control or validation for) is reported by the
 * project check with `MODEL_FIELD_TYPE_UNKNOWN`, naming the supported types, instead of being
 * accepted and then silently dropped when a form is generated. An `enum` field must list its
 * options, or its select would offer nothing; it is reported with `MODEL_ENUM_OPTIONS_MISSING`.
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

/** Project with one model whose `plan` field has type `type` and the extra spec text `extra`. */
function project(type: string, extra = ''): string {
  /** Project root. */
  const root = mkdtempSync(join(tmpdir(), 'model-field-type-'))
  roots.push(root)
  /** Files by relative path. */
  const files: Record<string, string> = {
    'part.project.json': JSON.stringify({ org: 'acme', project: 'shop' }),
    'models/signup.ts': `import { defineModel } from '@migaia/part-host'
export default defineModel({ fields: { email: { type: 'string' }, plan: { type: '${type}'${extra} } } })
`
  }
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true })
    writeFileSync(join(root, rel), text)
  }
  return root
}

/** Check messages carrying `code` for a `plan` field of `type` with spec text `extra`. */
async function typeFindings(
  type: string,
  extra = '',
  code = 'MODEL_FIELD_TYPE_UNKNOWN'
): Promise<string[]> {
  /** All findings of the project. */
  const findings = checkProject(await scanProject(project(type, extra)))
  /** Matching messages. */
  const out: string[] = []
  for (const finding of findings) if (finding.message.includes(code)) out.push(finding.message)
  return out
}

describe('model field type', () => {
  it('reports a type the form runtime does not support, naming the supported ones', async () => {
    /** Findings of a `color` field. */
    const findings = await typeFindings('color')
    expect(findings).toHaveLength(1)
    expect(findings[0]).toContain('plan')
    expect(findings[0]).toContain('boolean')
    expect(findings[0]).toContain('enum')
  })

  it('accepts a supported type', async () => {
    expect(await typeFindings('boolean')).toEqual([])
    expect(await typeFindings('enum', ", options: ['free', 'pro']")).toEqual([])
  })

  it('reports an enum field without options', async () => {
    /** Findings of an enum without options. */
    const findings = await typeFindings('enum', '', 'MODEL_ENUM_OPTIONS_MISSING')
    expect(findings).toHaveLength(1)
    expect(findings[0]).toContain('plan')
    expect(await typeFindings('enum', ', options: []', 'MODEL_ENUM_OPTIONS_MISSING')).toHaveLength(
      1
    )
  })
})
