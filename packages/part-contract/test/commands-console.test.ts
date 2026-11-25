import { describe, expect, it } from 'vitest'
import { Commands, VERSION_NOTE_POLICY, type ICommandName } from '../src/commands/index.ts'
import { H, K, NOTE } from './fixtures/command-examples.ts'

/** True when the command's input schema accepts the value. */
const ok = (name: ICommandName, value: unknown) =>
  (Commands[name].input['~standard'].validate(value) as { issues?: unknown }).issues === undefined
/** Project write fields. */
const pw = { project: 'p1', idempotencyKey: K }

describe('console commands', () => {
  it('declares workspace updates, asset replacement and unarchive', () => {
    expect(Commands['org.updateWorkspace']).toMatchObject({
      level: 'workspace',
      kind: 'write',
      agent: false,
      requires: { kind: 'workspace', access: 'admin' }
    })
    expect(ok('org.updateWorkspace', { idempotencyKey: K, name: 'x' })).toBe(false)
    expect(Commands['asset.replace']).toMatchObject({
      level: 'project',
      kind: 'write',
      agent: false
    })
    expect(ok('asset.replace', { ...pw, from: H, to: H, note: NOTE })).toBe(false)
    expect(ok('asset.replace', { ...pw, expectedVersion: 1, from: H, to: H })).toBe(false)
    expect(VERSION_NOTE_POLICY['asset.replace']).toBe('required')
    expect(Commands['org.unarchiveProject']).toMatchObject({
      level: 'project',
      kind: 'write',
      agent: false,
      requires: { kind: 'workspace', access: 'admin' }
    })
    expect(ok('org.unarchiveProject', pw)).toBe(true)
    expect(ok('org.archiveProject', { ...pw, archived: true })).toBe(false)
  })
})
