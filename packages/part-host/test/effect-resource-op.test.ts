/**
 * An effect calls operations of the resources it declares. One the resource does not have is
 * reported with `RESOURCE_OP_UNKNOWN`, whether the effect calls it or only names it in the type of
 * its context to pass the resource on; it would otherwise fail when the user triggers the effect.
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

/** Messages about unknown operations in a project whose effect module holds `source`. */
async function unknownOperations(source: string): Promise<string[]> {
  /** Project root. */
  const root = mkdtempSync(join(tmpdir(), 'effect-resource-op-'))
  roots.push(root)
  /** Files by relative path. */
  const files: Record<string, string> = {
    'part.project.json': JSON.stringify({ org: 'acme', project: 'shop' }),
    'resources/orders.ts': `import { defineResource } from '@migaia/part-host'
export default defineResource({ operations: { list: 'listOrders' }, reads: ['list'] })
export async function listOrders() { return [] }
`,
    'effects/open.ts': `import { defineEffect } from '@migaia/part-host'
${source}
export default defineEffect({ run: 'open', reads: [], writes: [], resources: ['orders'] })
`
  }
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true })
    writeFileSync(join(root, rel), text)
  }
  /** Messages of the check. */
  const out: string[] = []
  for (const finding of await checkProject(await scanProject(root)))
    if (finding.message.includes('RESOURCE_OP_UNKNOWN')) out.push(finding.message)
  return out
}

describe('resource operations of an effect', () => {
  it('reports a call of an operation the resource does not have, naming the ones it has', async () => {
    const found = await unknownOperations(
      'export async function open(ctx) { await ctx.resources.orders.remove({}) }'
    )
    expect(found).toHaveLength(1)
    expect(found[0]).toContain('remove')
    expect(found[0]).toContain('list')
  })

  it('reports an operation only the context type names', async () => {
    expect(
      await unknownOperations(
        `type ICtx = { readonly resources: { readonly orders: { remove(a: object): Promise<unknown> } } }
export async function open(ctx: ICtx) { await send(ctx.resources.orders) }`
      )
    ).toHaveLength(1)
  })

  it('reports an operation once when it is both typed and called', async () => {
    expect(
      await unknownOperations(
        `type ICtx = { readonly resources: { readonly orders: { remove(a: object): Promise<unknown> } } }
export async function open(ctx: ICtx) { await ctx.resources.orders.remove({}) }`
      )
    ).toHaveLength(1)
  })

  it('accepts stopping the running reads, which every resource with reads can do', async () => {
    expect(
      await unknownOperations(
        'export async function open(ctx) { await ctx.resources.orders.abort() }'
      )
    ).toEqual([])
  })

  it('accepts operations the resource has', async () => {
    expect(
      await unknownOperations(
        `type ICtx = { readonly resources: { readonly orders: { list(): Promise<unknown> } } }
export async function open(ctx: ICtx) { await ctx.resources.orders.list() }`
      )
    ).toEqual([])
  })
})
