import { describe, expect, it } from 'vitest'
import { Commands, type ICommandName } from '../src/commands/index.ts'
import { H, K } from './fixtures/command-examples.ts'

/** True when the command's input schema accepts the value. */
const ok = (name: ICommandName, value: unknown) =>
  (Commands[name].input['~standard'].validate(value) as { issues?: unknown }).issues === undefined
/** Project write fields. */
const pw = { project: 'p1', idempotencyKey: K }

describe('asset commands', () => {
  it('declares five project-level asset commands', () => {
    for (const name of ['asset.list', 'asset.get', 'asset.usages'] as const)
      expect(Commands[name]).toMatchObject({
        level: 'project',
        kind: 'read',
        agent: true,
        requires: { kind: 'project', access: 'read' }
      })
    for (const name of ['asset.describe', 'asset.delete'] as const)
      expect(Commands[name]).toMatchObject({
        level: 'project',
        kind: 'write',
        agent: false,
        requires: { kind: 'project', access: 'write' }
      })
    expect(ok('asset.list', { project: 'p1', scope: { level: 'tenant', id: 'acme' } })).toBe(false)
    const describe = { ...pw, expectedVersion: 1, id: H }
    expect(ok('asset.describe', { ...pw, id: H })).toBe(false)
    expect(ok('asset.describe', { ...describe, name: 'x'.repeat(201) })).toBe(false)
    expect(ok('asset.describe', { ...describe, note: 'x'.repeat(8001) })).toBe(false)
    expect(ok('asset.describe', { ...describe, filename: 'a' })).toBe(false)
    expect(ok('asset.describe', { ...describe, alt: 'a' })).toBe(false)
    expect(ok('asset.delete', { ...pw, id: H, force: true })).toBe(true)
    expect(ok('asset.delete', { ...pw, id: H, confirmUsages: 1 })).toBe(false)
    expect(Object.keys(Commands).filter((name) => /upload/i.test(name))).toEqual([])
  })
})
