import { afterEach, describe, expect, it } from 'vitest'
import { checkProject, type IFinding } from '../src/check.ts'
import { scanProject } from '../src/scan.ts'
import { cleanupFlowProjects, flowProject } from './helpers/flow-fixture.ts'

afterEach(cleanupFlowProjects)

/** Store module binding `source: 'ext'` with `body` providing the `ext` export. */
function sourceStore(body: string, exportName = 'ext'): string {
  return `import { defineStore } from '@migaia/part-host'\nexport default defineStore({ source: '${exportName}' })\n${body}\n`
}

/** Findings of a fresh project with `files`, grouped by unit path. */
async function findingsByPath(
  files: Readonly<Record<string, string>>
): Promise<Map<string, readonly IFinding[]>> {
  /** Project findings. */
  const findings = checkProject(await scanProject(flowProject(files)))
  /** Findings grouped by path. */
  const byPath = new Map<string, IFinding[]>()
  for (const finding of findings) {
    /** Bucket for the finding's path. */
    const bucket = byPath.get(finding.path) ?? []
    bucket.push(finding)
    byPath.set(finding.path, bucket)
  }
  return byPath
}

/** Messages of the findings at `path` that mention the store source rule. */
function sourceMessages(byPath: Map<string, readonly IFinding[]>, path: string): string[] {
  return (byPath.get(path) ?? [])
    .map((f) => f.message)
    .filter((m) => m.includes('must expose getState, setState, and subscribe'))
}

/** Messages of the undeclared-read drift findings at `path`. */
function driftMessages(byPath: Map<string, readonly IFinding[]>, path: string): string[] {
  return (byPath.get(path) ?? [])
    .filter((f) => f.message.includes('does not declare it in reads'))
    .map((f) => f.message)
}

describe('external store source exports', () => {
  it('accepts every statically readable complete source shape', async () => {
    /** Findings for valid source shapes. */
    const byPath = await findingsByPath({
      'stores/literal.ts': sourceStore(
        'export const ext = { getState() {}, setState() {}, "subscribe": () => () => {} }'
      ),
      'stores/klass.ts': sourceStore(
        'class Ext { getState() {} setState() {} subscribe() {} [Symbol.iterator]() {} }\nexport const ext = new Ext()'
      ),
      'stores/factory.ts': sourceStore(
        'function make() { const x = 1; return { getState: () => x, setState() {}, subscribe() {} } }\nexport const ext = make()'
      ),
      'stores/arrow-factory.ts': sourceStore(
        'const make = () => ({ getState() {}, setState() {}, subscribe() {} })\nexport const ext = (make() as any)'
      ),
      'stores/typed.ts': sourceStore(
        'declare const impl: any\nexport const ext: IExternalStore = impl'
      ),
      'stores/type-literal.ts': sourceStore(
        'declare const impl: any\nexport const ext: { getState(): void; setState(v: unknown): void; subscribe: () => void } = impl'
      ),
      'stores/renamed.ts': sourceStore(
        'const local = { getState() {}, setState() {}, subscribe() {} }\nexport { local as ext }'
      )
    })
    for (const name of [
      'literal',
      'klass',
      'factory',
      'arrow-factory',
      'typed',
      'type-literal',
      'renamed'
    ]) {
      expect(sourceMessages(byPath, `stores/${name}.ts`)).toEqual([])
    }
  })

  it('reports missing exports, unreadable shapes and missing methods', async () => {
    /** Findings for invalid source shapes. */
    const byPath = await findingsByPath({
      'stores/absent.ts': sourceStore('export const other = {}'),
      'stores/spread.ts': sourceStore('const base = {}\nexport const ext = { ...base }'),
      'stores/opaque.ts': sourceStore('declare const impl: any\nexport const ext = impl'),
      'stores/partial.ts': sourceStore('export const ext = { getState() {}, [key]: 1 }'),
      'stores/partial-type.ts': sourceStore(
        'declare const impl: any\nexport const ext: { getState(): void; ["setState"]: 1 } = impl'
      ),
      'stores/block-factory.ts': sourceStore(
        'function make() { if (Math.random()) {} }\nexport const ext = make()'
      ),
      'stores/body-less.ts': sourceStore('declare function make(): any\nexport const ext = make()')
    })
    /** Missing-method list of each invalid store. */
    const expected: Readonly<Record<string, string>> = {
      absent: 'getState, setState, subscribe',
      spread: 'getState, setState, subscribe',
      opaque: 'getState, setState, subscribe',
      partial: 'setState, subscribe',
      'partial-type': 'setState, subscribe',
      'block-factory': 'getState, setState, subscribe',
      'body-less': 'getState, setState, subscribe'
    }
    for (const [name, missing] of Object.entries(expected)) {
      expect(sourceMessages(byPath, `stores/${name}.ts`)).toEqual([
        `store source "ext" must expose getState, setState, and subscribe (missing: ${missing})`
      ])
    }
  })
})

describe('unit runtime imports', () => {
  it('reports alias, studio and non-unit imports and allows siblings and units', async () => {
    /** Findings for a part and an effect with mixed imports. */
    const byPath = await findingsByPath({
      'parts/panel/index.tsx': [
        `import { definePart } from '@migaia/part-host'`,
        `import { Button } from '@/components/ui/button'`,
        `import { cn } from '@/lib/utils'`,
        `import { secret } from '@/secret'`,
        `import { Studio } from '@migaia/part-plugin-studio/runtime'`,
        `import { helper } from './helper.ts'`,
        `import { orphan } from '../../lib/orphan.ts'`,
        `import { missing } from '../../lib/missing'`,
        `import prefs from '../../stores/prefs'`,
        `export default definePart({ component: 'Panel', props: {}, events: [] })`,
        `export function Panel() { return [Button, cn, secret, Studio, helper, orphan, missing, prefs] }`
      ].join('\n'),
      'parts/panel/helper.ts': 'export const helper = 1\n',
      'lib/orphan.ts': 'export const orphan = 1\n',
      'stores/prefs.ts': `import { defineStore } from '@migaia/part-host'\nexport default defineStore({ initial: 'initial' })\nexport const initial = { a: 1 }\n`
    })
    /** Messages for the part. */
    const messages = (byPath.get('parts/panel/index.tsx') ?? []).map((f) => f.message)
    expect(messages).toContain(
      'runtime import "@/secret" targets a file that is not a declared unit (use import type for types or register it as a unit)'
    )
    expect(messages).toContain(
      'app unit cannot import editor-only runtime "@migaia/part-plugin-studio/runtime" from framework/studio/'
    )
    expect(messages.some((m) => m.includes('"../../lib/orphan.ts" targets a file'))).toBe(true)
    expect(messages.some((m) => m.includes('"../../lib/missing" targets a file'))).toBe(true)
    expect(messages).toContain(
      'imports "../../stores/prefs" directly; declare it in the config and use the injected context instead'
    )
    expect(messages.some((m) => m.includes('@/components/ui/button'))).toBe(false)
    expect(messages.some((m) => m.includes('@/lib/utils'))).toBe(false)
    expect(messages.some((m) => m.includes('./helper.ts'))).toBe(false)
  })
})

describe('derive store reads', () => {
  it('flags stores read through destructuring or member access but not declared', async () => {
    /** Findings for derives reading undeclared stores. */
    const byPath = await findingsByPath({
      'stores/prefs.ts': `import { defineStore } from '@migaia/part-host'\nexport default defineStore({ initial: 'initial' })\nexport const initial = { a: 1 }\n`,
      'stores/user.ts': `import { defineStore } from '@migaia/part-host'\nexport default defineStore({ initial: 'initial' })\nexport const initial = { name: '' }\n`,
      'derives/destructured.ts': `import { defineDerive } from '@migaia/part-host'\nexport default defineDerive({ reads: ['prefs.a'], compute: 'pick' })\nexport function pick({ prefs, user, ['x']: y }: any) { return [prefs, user, y] }\n`,
      'derives/member.ts': `import { defineDerive } from '@migaia/part-host'\nexport default defineDerive({ reads: ['prefs.a'], compute: 'pick' })\nexport const pick = (s: any) => s.prefs.a + s['user'].name\n`,
      'derives/missing.ts': `import { defineDerive } from '@migaia/part-host'\nexport default defineDerive({ reads: ['ghost.a'], compute: 'pick' })\nexport const pick = () => 1\n`
    })
    expect(driftMessages(byPath, 'derives/destructured.ts')).toEqual([
      'derive reads store "user" but does not declare it in reads'
    ])
    expect(driftMessages(byPath, 'derives/member.ts')).toEqual([
      'derive reads store "user" but does not declare it in reads'
    ])
    /** Fix attached to the member-access drift. */
    const fix = (byPath.get('derives/member.ts') ?? []).find((f) => f.fix !== undefined)?.fix
    expect(fix).toEqual({
      command: 'set-unit-config',
      payload: {
        address: 'derive:member',
        kind: 'derive',
        id: 'member',
        merge: true,
        config: { reads: ['prefs.a', 'user'] }
      }
    })
    expect((byPath.get('derives/missing.ts') ?? []).map((f) => f.message)).toContain(
      '[UNIT_NOT_FOUND] derive reads "ghost.a": unknown store "ghost"'
    )
  })
})
