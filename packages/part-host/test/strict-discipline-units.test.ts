import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { checkProject, HostErrorCode, MAX_UNIT_CODE_LINES, scanProject } from '../src/index.ts'

/** Temporary project directories removed after each test. */
const temps: string[] = []

afterEach(() => {
  while (temps.length > 0) {
    /** Temporary project root being removed. */
    const dir = temps.pop()
    if (dir !== undefined) rmSync(dir, { recursive: true, force: true })
  }
})

/** Creates an isolated temporary Tianshu project root with `part.project.json`. */
function createTempProject(): string {
  /** Temporary project directory. */
  const dir = mkdtempSync(join(tmpdir(), 'part-host-strict-units-'))
  temps.push(dir)
  writeFileSync(
    join(dir, 'part.project.json'),
    JSON.stringify({ org: 'acme', workspace: 'demo', project: 'strict-check' }),
    'utf8'
  )
  return dir
}

/** Builds a valid effect module body containing `extraLines` executable code lines. */
function buildEffectWithCodeLines(fnName: string, extraLines: number): string {
  const bodyLines: string[] = []
  for (let i = 0; i < extraLines; i += 1) {
    bodyLines.push(`  const v${i} = ${i}`)
  }
  return `import { defineEffect } from '@migaia/part-host'

// Comment lines must not count toward the 150-line ceiling.

export async function ${fnName}(): Promise<number> {
${bodyLines.join('\n')}
  return ${extraLines}
}

export default defineEffect({
  run: '${fnName}',
  reads: [],
  writes: [],
  resources: []
})
`
}

/** Builds a valid derive module body containing `extraLines` executable code lines. */
function buildDeriveWithCodeLines(fnName: string, extraLines: number): string {
  const bodyLines: string[] = []
  for (let i = 0; i < extraLines; i += 1) {
    bodyLines.push(`  const d${i} = ${i}`)
  }
  return `import { defineDerive } from '@migaia/part-host'

export function ${fnName}(): number {
${bodyLines.join('\n')}
  return ${extraLines}
}

export default defineDerive({
  reads: [],
  compute: '${fnName}'
})
`
}

describe('strict project-local part origin and effect/derive discipline checks', () => {
  it('checks project-local parts under parts/ even when they declare library: studio', async () => {
    const root = createTempProject()
    const partDir = join(root, 'parts', 'studio-panel')
    mkdirSync(partDir, { recursive: true })
    writeFileSync(
      join(partDir, 'index.tsx'),
      `import { useState } from 'react'
import { definePart } from '@migaia/part-host'

export function StudioPanel() {
  const [open, setOpen] = useState(false)
  return <button onClick={() => setOpen(!open)}>Open Inspector</button>
}

export default definePart({
  library: 'studio',
  component: 'StudioPanel',
  props: {}
})
`,
      'utf8'
    )

    const project = await scanProject(root)
    const unit = project.units.get('part:studio:studio-panel')
    expect(unit?.origin).toBe('project')

    const findings = checkProject(project, { strict: true })
    const codes = findings.map((f) => f.code)
    expect(codes).toContain(HostErrorCode.APP_PART_STATE)
    expect(codes).toContain(HostErrorCode.APP_PART_TEXT)
  })

  it('flags EFFECT_ACTION_SWITCH on string-action dispatcher effects and allows single-purpose effects', async () => {
    const root = createTempProject()
    const effectsDir = join(root, 'effects')
    mkdirSync(effectsDir, { recursive: true })

    // 1. Switch-based dispatcher effect -> MUST fail EFFECT_ACTION_SWITCH.
    writeFileSync(
      join(effectsDir, 'switch-dispatcher.ts'),
      `import { defineEffect } from '@migaia/part-host'

export async function runSwitchDispatcher(input: { readonly action: string }): Promise<void> {
  switch (input.action) {
    case 'create-workspace':
      return
    case 'delete-workspace':
      return
    default:
      return
  }
}

export default defineEffect({
  run: 'runSwitchDispatcher',
  reads: [],
  writes: [],
  resources: []
})
`,
      'utf8'
    )

    // 2. If/else-if string action dispatcher effect -> MUST fail EFFECT_ACTION_SWITCH.
    writeFileSync(
      join(effectsDir, 'if-dispatcher.ts'),
      `import { defineEffect } from '@migaia/part-host'

export async function runIfDispatcher(action: string): Promise<void> {
  if (action === 'open-modal') {
    return
  }
  if (action === 'close-modal') {
    return
  }
}

export default defineEffect({
  run: 'runIfDispatcher',
  reads: [],
  writes: [],
  resources: []
})
`,
      'utf8'
    )

    // 3. Normal single-purpose effect (checks domain status, not action dispatch) -> MUST pass.
    writeFileSync(
      join(effectsDir, 'publish-order.ts'),
      `import { defineEffect } from '@migaia/part-host'

export async function runPublishOrder(status: string): Promise<string> {
  if (status === 'draft') return 'pending'
  if (status === 'pending') return 'published'
  return status
}

export default defineEffect({
  run: 'runPublishOrder',
  reads: [],
  writes: [],
  resources: []
})
`,
      'utf8'
    )

    const project = await scanProject(root)
    const findings = checkProject(project, { strict: true })
    const switchFindings = findings.filter((f) => f.code === HostErrorCode.EFFECT_ACTION_SWITCH)
    const addresses = switchFindings.map((f) => f.address)
    expect(addresses).toContain('effect:switch-dispatcher')
    expect(addresses).toContain('effect:if-dispatcher')
    expect(addresses).not.toContain('effect:publish-order')
  })

  it('flags UNIT_TOO_LARGE on effects and derives exceeding 150 code lines and passes at <= 150', async () => {
    const root = createTempProject()
    const effectsDir = join(root, 'effects')
    const derivesDir = join(root, 'derives')
    mkdirSync(effectsDir, { recursive: true })
    mkdirSync(derivesDir, { recursive: true })

    // Exactly 150 code lines (10 boilerplate code lines + 140 body lines) -> PASS.
    writeFileSync(
      join(effectsDir, 'exact-limit.ts'),
      buildEffectWithCodeLines('runExactLimit', MAX_UNIT_CODE_LINES - 10),
      'utf8'
    )
    // 151 code lines -> FAIL UNIT_TOO_LARGE.
    writeFileSync(
      join(effectsDir, 'over-limit.ts'),
      buildEffectWithCodeLines('runOverLimit', MAX_UNIT_CODE_LINES - 9),
      'utf8'
    )
    // Derive with <= 150 code lines -> PASS.
    writeFileSync(
      join(derivesDir, 'small-view.ts'),
      buildDeriveWithCodeLines('computeSmallView', 20),
      'utf8'
    )
    // Derive with > 150 code lines -> FAIL UNIT_TOO_LARGE.
    writeFileSync(
      join(derivesDir, 'huge-view.ts'),
      buildDeriveWithCodeLines('computeHugeView', MAX_UNIT_CODE_LINES),
      'utf8'
    )

    const project = await scanProject(root)
    const findings = checkProject(project, { strict: true })
    const tooLarge = findings.filter((f) => f.code === HostErrorCode.UNIT_TOO_LARGE)
    const addresses = tooLarge.map((f) => f.address)
    expect(addresses).toContain('effect:over-limit')
    expect(addresses).toContain('derive:huge-view')
    expect(addresses).not.toContain('effect:exact-limit')
    expect(addresses).not.toContain('derive:small-view')
  })

  it('flags PART_EXAMPLE_MISSING on library parts without examples and passes when examples or editor.examples is non-empty', async () => {
    const root = createTempProject()
    const libRoot = join(root, 'libs', 'acme-ui')
    mkdirSync(join(libRoot, 'parts', 'no-examples'), { recursive: true })
    mkdirSync(join(libRoot, 'parts', 'with-top-examples'), { recursive: true })
    mkdirSync(join(libRoot, 'parts', 'with-editor-examples'), { recursive: true })

    writeFileSync(
      join(libRoot, 'part.project.json'),
      JSON.stringify({ org: 'acme', project: 'acme-ui', library: 'workspace' }),
      'utf8'
    )
    writeFileSync(
      join(root, 'part.config.ts'),
      `export default { libraries: { 'acme-ui': './libs/acme-ui' } }\n`,
      'utf8'
    )
    writeFileSync(
      join(libRoot, 'parts', 'no-examples', 'index.tsx'),
      `import { definePart } from '@migaia/part-host'
export function NoExamples() { return <div /> }
export default definePart({ component: 'NoExamples', props: {}, events: [] })
`,
      'utf8'
    )
    writeFileSync(
      join(libRoot, 'parts', 'with-top-examples', 'index.tsx'),
      `import { definePart } from '@migaia/part-host'
export function WithTopExamples() { return <div /> }
export default definePart({
  component: 'WithTopExamples',
  props: {},
  events: [],
  examples: [{ label: 'Demo' }]
})
`,
      'utf8'
    )
    writeFileSync(
      join(libRoot, 'parts', 'with-editor-examples', 'index.tsx'),
      `import { definePart } from '@migaia/part-host'
export function WithEditorExamples() { return <div /> }
export default definePart({
  component: 'WithEditorExamples',
  props: {},
  events: [],
  editor: { examples: [{ label: 'Editor Demo' }] }
})
`,
      'utf8'
    )

    const project = await scanProject(root)
    const findings = checkProject(project, { strict: true })
    const missing = findings.filter((f) => f.code === HostErrorCode.PART_EXAMPLE_MISSING)
    expect(missing.map((f) => f.address)).toEqual(['part:acme-ui:no-examples'])
    expect(missing[0]?.level).toBe('warning')
  })
})
