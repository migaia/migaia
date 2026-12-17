/**
 * Every place the host resolves a project import honours the project's `tsconfig.json` path
 * aliases: the unit import rule, the relationship graph, unit type shapes, strict escape-leaf
 * checks and the integration dependency check. An aliased import is judged by the file it names,
 * like a relative import; a `@/` import no alias resolves keeps today's finding.
 */
import { afterEach, describe, expect, it } from 'vitest'
import {
  buildGraph,
  checkProject,
  checkProjectIntegrations,
  projectUnitTypes,
  scanProject,
  type IFinding
} from '../src/index.ts'
import { cleanupFlowProjects, flowProject } from './helpers/flow-fixture.ts'

afterEach(cleanupFlowProjects)

/** Project `tsconfig.json` mapping `@/*` to the project root and `@fmt` to the format helper. */
const TSCONFIG = JSON.stringify({
  compilerOptions: {
    paths: {
      '@/*': ['./*'],
      '@fmt': ['./helpers/fmt.ts'],
      '#kit/*': ['./.part/libs/kit/*']
    }
  }
})

/** Declared helper unit exporting `fmt`. */
const HELPER = `import { defineHelper } from '@migaia/part-host'\nexport default defineHelper({})\nexport function fmt(value: string): string { return value.trim() }\n`

/** Store unit `prefs`. */
const STORE = `import { defineStore } from '@migaia/part-host'\nexport default defineStore({ initial: 'initial' })\nexport const initial = { a: 1 }\n`

/** Part `panel` whose module starts with `imports` and renders the imported names. */
function panel(imports: readonly string[], names: readonly string[]): string {
  return [
    `import { definePart } from '@migaia/part-host'`,
    ...imports,
    `export default definePart({ component: 'Panel', props: {}, events: [] })`,
    `export function Panel() { return [${names.join(', ')}] }`,
    ''
  ].join('\n')
}

/** Messages of `findings` at `path`. */
function messagesAt(findings: readonly IFinding[], path: string): string[] {
  return findings.filter((finding) => finding.path === path).map((finding) => finding.message)
}

describe('unit import rule with aliases', () => {
  it('accepts an aliased declared unit and rejects an aliased non-unit or store', async () => {
    /** Project whose part imports through `@/` and `@fmt`. */
    const root = flowProject({
      'tsconfig.json': TSCONFIG,
      'helpers/fmt.ts': HELPER,
      'lib/plain.ts': 'export const plain = 1\n',
      'stores/prefs.ts': STORE,
      'parts/panel/index.tsx': panel(
        [
          `import { fmt } from '@/helpers/fmt.ts'`,
          `import { fmt as again } from '@/helpers/fmt'`,
          `import { fmt as exact } from '@fmt'`,
          `import { plain } from '@/lib/plain.ts'`,
          `import { nowhere } from '@/lib/nowhere.ts'`,
          `import prefs from '@/stores/prefs.ts'`
        ],
        ['fmt', 'again', 'exact', 'plain', 'nowhere', 'prefs']
      )
    })
    /** Messages of the part. */
    const messages = messagesAt(checkProject(await scanProject(root)), 'parts/panel/index.tsx')
    expect(messages.some((message) => message.includes('"@/helpers/fmt.ts"'))).toBe(false)
    expect(messages.some((message) => message.includes('"@/helpers/fmt"'))).toBe(false)
    expect(messages.some((message) => message.includes('"@fmt"'))).toBe(false)
    expect(messages).toContain(
      'runtime import "@/lib/plain.ts" targets a file that is not a declared unit (use import type for types or register it as a unit)'
    )
    expect(messages).toContain(
      'runtime import "@/lib/nowhere.ts" targets a file that is not a declared unit (use import type for types or register it as a unit)'
    )
    expect(messages).toContain(
      'imports "@/stores/prefs.ts" directly; declare it in the config and use the injected context instead'
    )
  })

  it('keeps rejecting @/ imports when the project declares no alias', async () => {
    /** Project without a tsconfig. */
    const root = flowProject({
      'helpers/fmt.ts': HELPER,
      'parts/panel/index.tsx': panel([`import { fmt } from '@/helpers/fmt.ts'`], ['fmt'])
    })
    /** Messages of the part. */
    const messages = messagesAt(checkProject(await scanProject(root)), 'parts/panel/index.tsx')
    expect(messages).toContain(
      'runtime import "@/helpers/fmt.ts" targets a file that is not a declared unit (use import type for types or register it as a unit)'
    )
  })
})

describe('graph with aliases', () => {
  it('records uses-helper edges for aliased imports', async () => {
    /** Project whose part imports the helper through an alias. */
    const root = flowProject({
      'tsconfig.json': TSCONFIG,
      'helpers/fmt.ts': HELPER,
      'parts/panel/index.tsx': panel([`import { fmt } from '@/helpers/fmt'`], ['fmt'])
    })
    /** Graph edges. */
    const edges = buildGraph(await scanProject(root)).edges
    expect(edges).toContainEqual({ from: 'part:panel', to: 'helper:fmt', type: 'uses-helper' })
  })
})

describe('unit types with aliases', () => {
  it('follows an aliased type import to read a store shape', async () => {
    /** Project whose store annotates its state with an aliased type. */
    const root = flowProject({
      'tsconfig.json': TSCONFIG,
      'types/row.ts': 'export type IRow = { readonly name: string; readonly tags: string[] }\n',
      'stores/rows.ts': `import { defineStore } from '@migaia/part-host'\nimport type { IRow } from '@/types/row.ts'\nexport default defineStore({ initial: 'initial' })\nexport const initial: IRow = { name: 'a', tags: [] }\n`
    })
    /** Store shape. */
    const shape = projectUnitTypes(await scanProject(root))['store:rows']
    expect(shape).toMatchObject({
      kind: 'object',
      fields: { name: { kind: 'string' }, tags: { kind: 'array', item: { kind: 'string' } } }
    })
  })
})

describe('strict escape leaves with aliases', () => {
  it('reports an aliased store import of a library part as PART_SIDE_EFFECT', async () => {
    /** Library folder inside the project. */
    const kit = '.part/libs/kit'
    /** Project with the `kit` library whose part imports a store through `#kit/*`. */
    const root = flowProject({
      'tsconfig.json': TSCONFIG,
      [`${kit}/part.project.json`]: JSON.stringify({ org: 'acme', project: 'kit', library: 'kit' }),
      'part.libs.lock.json': JSON.stringify({
        version: 1,
        libraries: { kit: { path: `./${kit}`, version: '1.0.0', integrity: 'sha256-k' } }
      }),
      [`${kit}/stores/cart.ts`]: STORE,
      [`${kit}/parts/saver/index.tsx`]: [
        `import { definePart } from '@migaia/part-host'`,
        `import * as cart from '#kit/stores/cart.ts'`,
        `export default definePart({ component: 'Saver', props: { text: 'string' }, events: [], examples: [{ text: 'a' }], escape: { reason: 'measures its own box', kind: 'dom-measure' } })`,
        `export function Saver(props: any) {`,
        `  return <span data-n={String(cart)}>{props.text}</span>`,
        `}`,
        ''
      ].join('\n')
    })
    /** Codes of the saver part's strict findings. */
    const codes = checkProject(await scanProject(root), { strict: true })
      .filter((finding) => finding.address?.endsWith(':saver') === true)
      .map((finding) => finding.code)
    expect(codes).toContain('PART_SIDE_EFFECT')
  })
})

describe('integration dependency check with aliases', () => {
  it('does not treat an exact alias as an npm package', async () => {
    /** Project whose part imports the helper through the exact `@fmt` alias. */
    const root = flowProject({
      'tsconfig.json': TSCONFIG,
      'helpers/fmt.ts': HELPER,
      'parts/panel/index.tsx': panel([`import { fmt } from '@fmt'`], ['fmt'])
    })
    /** Integration findings. */
    const findings = checkProjectIntegrations(await scanProject(root))
    expect(findings.filter((finding) => finding.code === 'UNDECLARED_DEPENDENCY')).toEqual([])
  })
})
