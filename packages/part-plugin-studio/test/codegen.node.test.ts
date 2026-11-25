import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createPartHost } from '@migaia/part-host/sdk'
import { reactCodegenPlugin } from '@migaia/part-plugin-react/codegen'
import { afterEach, describe, expect, it } from 'vitest'
import { studioCodegenPlugin } from '../src/codegen.ts'

/** Temporary project directories cleaned up after each test. */
const tempDirs: string[] = []

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** Creates a temporary directory for a synthetic studio project. */
function makeTempProject(): string {
  /** Directory path. */
  const dir = mkdtempSync(join(tmpdir(), 'part-studio-codegen-'))
  tempDirs.push(dir)
  return dir
}

describe('@migaia/part-plugin-studio/codegen', () => {
  it('registers studio-domain primitives via PartHost and rejects generic studio:* widgets', async () => {
    /** Temporary studio project directory. */
    const root = makeTempProject()
    mkdirSync(join(root, 'parts'), { recursive: true })
    mkdirSync(join(root, 'pages'), { recursive: true })
    writeFileSync(
      join(root, 'parts', 'button.ts'),
      `import { defineCodegenPart } from '@migaia/part-host/sdk'\nexport const BadButton = () => null\nexport default defineCodegenPart({ library: 'studio', component: 'BadButton', props: {} })\n`
    )
    writeFileSync(
      join(root, 'pages', 'editor.json'),
      JSON.stringify({
        id: 'editor',
        root: { id: 'canvas', part: 'studio:canvas', props: { targetUrl: '/preview' } }
      })
    )

    /** Unified PartHost assembled with configurable React target and studio plugins. */
    const host = await createPartHost({
      plugins: [reactCodegenPlugin(), studioCodegenPlugin({ enforceNamespace: true })]
    })
    try {
      /** Registered plugin definitions keyed by `<kind>:<id>`. */
      const defs = new Map(host.definitions().map((def) => [`${def.kind}:${def.id}`, def]))
      expect(defs.get('part:studio:canvas')?.moduleSpecifier).toBe('@migaia/part-plugin-studio')
      expect(defs.get('hook:studio:live-tick')?.moduleSpecifier).toBe('@migaia/part-plugin-studio')

      /** Scanned project and capability graph. */
      const project = host.scan(root)
      const graph = host.graph(project)
      /** Findings returned by AST check + studio check pipeline. */
      const findings = host.check(project, graph)
      expect(findings.some((finding) => finding.message.includes('studio:button'))).toBe(true)
    } finally {
      await host.dispose()
    }
  })
})
