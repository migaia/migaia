/**
 * The service's deletion steps, refusals and limits are rules units of its own metadata project, so
 * an agent finds each by address. The units keep their limits, name every step once, and the
 * service follows them: the days a deleted workspace is kept come from the unit.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { resolve } from 'node:path'
import { checkProject, findInProject, scanProject } from '@migaia/part-host'
import { Harness, key } from './identity/harness.ts'

/** Harnesses to close after each test. */
const open: Harness[] = []

/** Metadata project of the service. */
const ROOT = resolve(import.meta.dirname, '../metadata')

/** Lists of a rules group that name steps or refusals, with the names each may hold. */
function stepLists(
  group: object,
  path: string
): { readonly path: string; readonly value: string[]; readonly options: string[] }[] {
  return Object.entries(group).flatMap(([name, entry]) =>
    !Object.hasOwn(entry, 'value')
      ? stepLists(entry, `${path}.${name}`)
      : Array.isArray(entry.value)
        ? [{ path: `${path}.${name}`, value: entry.value, options: entry.options }]
        : []
  )
}

afterEach(async () => {
  for (const h of open.splice(0)) await h.close()
})

describe('service rules', () => {
  it('are a metadata project without findings, where an agent finds a step', async () => {
    const project = await scanProject(ROOT)
    expect(checkProject(project).filter((finding) => finding.level === 'error')).toEqual([])
    const addresses = findInProject(project, { query: 'keepDays' }).items.map((hit) => hit.address)
    expect(addresses).toContain('rules:removal#keepDays')
  })

  it('run every known step exactly once', async () => {
    const project = await scanProject(ROOT)
    const lists = [...project.units.values()].flatMap((unit) =>
      // Only the removal units list steps; other lists, such as plugin groups, pick from a range.
      unit.config.kind === 'rules' && unit.id.endsWith('removal')
        ? stepLists(unit.config.rules, unit.id)
        : []
    )
    expect(lists.length).toBeGreaterThan(0)
    for (const { path, value, options } of lists)
      expect([path, value.toSorted()]).toEqual([path, options.toSorted()])
  })

  it('tell how long a deleted workspace is kept', async () => {
    const h = await Harness.open({ catalogFacts: true })
    open.push(h)
    const { session } = await h.signup('o@x.io', 'O')
    const created = await h.call(
      'org.createTenant',
      { idempotencyKey: key(), name: 'Acme' },
      { session }
    )
    const tenant = created.body.output.tenant.id as string
    await h.call(
      'org.createWorkspace',
      { idempotencyKey: key(), id: 'shop', title: 'shop' },
      { session, tenant }
    )
    const target = { session, tenant, workspace: 'shop' }
    const contents = await h.call('org.workspaceContents', {}, target)
    expect(contents.body.output.keepDays).toBe(30)
    await h.call('org.deleteWorkspace', { confirm: 'shop' }, target)
    const kept = await h.call('org.listDeletedWorkspaces', {}, { session, tenant })
    expect(kept.body.output.items[0].purgeInSeconds).toBe(contents.body.output.keepDays * 86400)
  })
})
