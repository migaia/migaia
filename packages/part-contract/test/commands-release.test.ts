import { describe, expect, it } from 'vitest'
import { checkJsonValue, toCatalogSchema } from '../src/index.ts'
import { Commands, VERSION_NOTE_POLICY, type ICommandName } from '../src/commands/index.ts'
import { K } from './fixtures/command-examples.ts'

/** True when the command's input schema accepts the value. */
const ok = (name: ICommandName, value: unknown) =>
  (Commands[name].input['~standard'].validate(value) as { issues?: unknown }).issues === undefined
/** Project write fields. */
const pw = { project: 'p1', idempotencyKey: K }
/** A project summary row. */
const env = { publicRead: false }
const project = {
  id: 'p1',
  title: 'P',
  environments: { dev: env, staging: env, prod: env },
  settings: { saveRetention: 10 },
  createdBy: 'u',
  archived: false,
  deleted: false,
  version: 1,
  can: { write: true, publish: true, admin: true, archive: true, delete: true }
}

describe('release.setPublicRead', () => {
  it('sets public read without notes or versions', () => {
    expect(Commands['release.setPublicRead']).toMatchObject({
      level: 'project',
      kind: 'write',
      agent: false,
      idempotency: 'key',
      requires: { kind: 'project', access: 'publish' }
    })
    expect(ok('release.setPublicRead', { ...pw, env: 'prod', public: true })).toBe(true)
    expect(ok('release.setPublicRead', { ...pw, env: 'qa', public: true })).toBe(false)
    expect(ok('release.setPublicRead', { ...pw, env: 'prod', public: 'yes' })).toBe(false)
    expect(
      ok('release.setPublicRead', { ...pw, env: 'prod', public: true, note: { title: 'x' } })
    ).toBe(false)
    expect(
      ok('release.setPublicRead', { ...pw, env: 'prod', public: true, expectedVersion: 1 })
    ).toBe(false)
    expect(VERSION_NOTE_POLICY['release.setPublicRead']).toBeUndefined()
    const list = toCatalogSchema(Commands['org.listProjects'].output)
    expect(checkJsonValue(list, { items: [project] })).toBeUndefined()
    expect(
      checkJsonValue(list, {
        items: [{ ...project, environments: { ...project.environments, dev: {} } }]
      })
    ).toBeDefined()
    expect(
      ok('org.createProject', {
        idempotencyKey: K,
        id: 'p1',
        title: 'P',
        environments: { dev: { publicRead: true } }
      })
    ).toBe(false)
    expect(
      ok('org.updateProject', {
        ...pw,
        expectedVersion: 1,
        environments: { dev: { publicRead: true } }
      })
    ).toBe(false)
  })
})
