/**
 * An effect may hand its store or resource handles to a helper (`failAction(ctx.stores.session,
 * …)`, `sendInDialog(ctx, …)`); the helper reads, writes or calls through them. The contract check
 * then counts the handed handles as used, so a declared store or resource is not reported as
 * unused. A declared store the effect neither touches nor hands over is still reported.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { checkProject, scanProject } from '../src/index.ts'

/** Temporary project roots removed after each test. */
const roots: string[] = []

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

/** Project with stores `session` and `ui`, resource `api` and effect `go` of `source`. */
function projectWith(source: string): string {
  /** Project root. */
  const root = mkdtempSync(join(tmpdir(), 'effect-handoff-'))
  roots.push(root)
  for (const dir of ['stores', 'resources', 'effects']) mkdirSync(join(root, dir))
  for (const id of ['session', 'ui']) {
    writeFileSync(
      join(root, `stores/${id}.ts`),
      `import { defineStore } from '@migaia/part-host'\nexport const initial = { a: '' }\nexport default defineStore({ initial: 'initial' })\n`
    )
  }
  writeFileSync(
    join(root, 'resources/api.ts'),
    `import { defineResource } from '@migaia/part-host'\nexport function load() { return 1 }\nexport default defineResource({ operations: { load: 'load' } })\n`
  )
  writeFileSync(join(root, 'effects/go.ts'), source)
  return root
}

/** Contract findings of effect `go`. */
async function driftOf(root: string): Promise<string[]> {
  return checkProject(await scanProject(root), { scope: 'effect:go' })
    .filter((finding) => finding.code === 'CONTRACT_DRIFT')
    .map((finding) => finding.message)
}

describe('handles an effect hands to a helper', () => {
  it('counts a handed store handle and a handed context as used', async () => {
    /** Effect that only passes its handles on. */
    const root = projectWith(`import { defineEffect } from '@migaia/part-host'
function fail(store: any) { store.setField('a', 'x') }
function send(ctx: any) { return ctx.resources.api.load() }
export async function run(ctx: any) {
  fail(ctx.stores.session)
  await send(ctx)
}
export default defineEffect({ run: 'run', reads: [], writes: ['session', 'ui'], resources: ['api'] })
`)
    expect(await driftOf(root)).toEqual([])
  })

  it('still reports a declared store the effect never touches or hands over', async () => {
    /** Effect that hands over only `session`. */
    const root = projectWith(`import { defineEffect } from '@migaia/part-host'
function fail(store: any) { store.setField('a', 'x') }
export function run(ctx: any) { fail(ctx.stores.session) }
export default defineEffect({ run: 'run', reads: [], writes: ['session', 'ui'], resources: [] })
`)
    expect(await driftOf(root)).toEqual(['declares write of store "ui" but never writes it'])
  })

  it('follows a store kept in a variable or taken out of the stores', async () => {
    /** Effect that names its handles before using them. */
    const root = projectWith(`import { defineEffect } from '@migaia/part-host'
export async function run(ctx: any) {
  const { session } = ctx.stores
  const ui = ctx.stores.ui
  const { api: remote } = ctx.resources
  ui.setField('a', await remote.load(session.get().a))
}
export default defineEffect({ run: 'run', reads: ['session'], writes: ['ui'], resources: ['api'] })
`)
    expect(await driftOf(root)).toEqual([])
  })

  it('reports an undeclared write made through a variable', async () => {
    /** Effect writing `ui` while declaring only a read of it. */
    const root = projectWith(`import { defineEffect } from '@migaia/part-host'
export function run(ctx: any) {
  const { ui } = ctx.stores
  ui.setField('a', 'x')
}
export default defineEffect({ run: 'run', reads: ['ui'], writes: [], resources: [] })
`)
    expect(await driftOf(root)).toEqual(['writes store "ui" but does not declare it in writes'])
  })
})
