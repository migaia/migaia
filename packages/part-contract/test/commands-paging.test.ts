import { describe, expect, it } from 'vitest'
import { checkJsonValue, toCatalogSchema } from '../src/index.ts'
import { Commands, type ICommandName } from '../src/commands/index.ts'
import { commandExamples } from './fixtures/command-examples.ts'

/** The seventeen paged commands. */
const PAGED: ICommandName[] = [
  'org.listWorkspaces',
  'org.listProjects',
  'org.members',
  'material.list',
  'material.history',
  'material.usages',
  'blueprint.list',
  'draft.history',
  'draft.conflicts',
  'release.history',
  'audit.list',
  'dev.outbox',
  'asset.list',
  'asset.usages',
  'auth.listSessions',
  'org.listInvites',
  'auth.listPersonalTokens'
]
/** True when the command's input schema accepts the value. */
const ok = (name: ICommandName, value: unknown) =>
  (Commands[name].input['~standard'].validate(value) as { issues?: unknown }).issues === undefined

describe('paging', () => {
  it('adds the page input and output to exactly the paged commands', () => {
    expect(PAGED).toHaveLength(17)
    for (const name of PAGED) {
      const input = toCatalogSchema(Commands[name].input) as {
        properties: Record<string, { maximum?: number }>
      }
      expect(input.properties.limit?.maximum).toBe(200)
      const base = commandExamples[name] as object
      expect(ok(name, { ...base, limit: 1, cursor: 'c' })).toBe(true)
      expect(ok(name, { ...base, limit: 0 })).toBe(false)
      expect(ok(name, { ...base, limit: 201 })).toBe(false)
      expect(ok(name, { ...base, cursor: 'x'.repeat(513) })).toBe(false)
      expect(
        checkJsonValue(toCatalogSchema(Commands[name].output), { items: [], next: 'x' })
      ).toBeUndefined()
    }
    for (const [name, definition] of Object.entries(Commands)) {
      if (PAGED.includes(name as ICommandName)) continue
      const input = toCatalogSchema(definition.input) as {
        properties?: Record<string, unknown>
        oneOf?: { properties: Record<string, unknown> }[]
      }
      for (const branch of input.oneOf ?? [input]) {
        expect(Object.keys(branch.properties ?? {})).not.toContain('limit')
        expect(Object.keys(branch.properties ?? {})).not.toContain('cursor')
      }
    }
  })
})
