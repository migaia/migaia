import { describe, expect, it } from 'vitest'
import { checkJsonValue, toCatalogSchema } from '../src/index.ts'
import { commandCatalog, Commands, commandTool } from '../src/commands/index.ts'

/** Dot paths of `x-secret` positions under a schema. */
function secrets(schema: unknown, base: string, out: string[]): string[] {
  if (typeof schema !== 'object' || schema === null) return out
  const record = schema as Record<string, unknown>
  if (record['x-secret'] === true) out.push(base)
  for (const [name, child] of Object.entries((record.properties as object) ?? {}))
    secrets(child, base === '' ? name : `${base}.${name}`, out)
  for (const branch of (record.oneOf as unknown[]) ?? []) secrets(branch, base, out)
  if (record.items !== undefined) secrets(record.items, `${base}[]`, out)
  return out
}

describe('secret annotations', () => {
  it('marks exactly the documented 13 inputs and 3 outputs', () => {
    const found: string[] = []
    for (const definition of Object.values(Commands)) {
      for (const path of secrets(toCatalogSchema(definition.input), '', []))
        found.push(`${definition.name} in ${path}`)
      for (const path of secrets(toCatalogSchema(definition.output), '', []))
        found.push(`${definition.name} out ${path}`)
    }
    expect(found.sort()).toEqual(
      [
        'auth.changePassword in currentPassword',
        'auth.changePassword in newPassword',
        'auth.confirmEmailChange in token',
        'auth.createPersonalToken out token',
        'auth.inviteInfo in token',
        'auth.login in password',
        'auth.requestEmailChange in currentPassword',
        'auth.resetPassword in password',
        'auth.resetPassword in token',
        'auth.signup in inviteToken',
        'auth.signup in password',
        'editor.launch out url',
        'editor.redeem in ticket',
        'org.acceptInvite in token',
        'org.bootstrap in owner.password',
        'org.issueToken out token'
      ].sort()
    )
  })

  it('keeps annotations in the catalog and tools and ignores them when checking', () => {
    const entry = commandCatalog({ dev: true }).find((e) => e.name === 'auth.login')!
    expect(secrets(entry.input, '', [])).toEqual(['password'])
    expect(secrets(commandTool(Commands['org.issueToken']).outputSchema, '', [])).toEqual(['token'])
    const schema = { type: 'string', maxLength: 3 }
    for (const value of ['ab', 'abcd', 1])
      expect(checkJsonValue({ ...schema, 'x-secret': true }, value)).toEqual(
        checkJsonValue(schema, value)
      )
  })
})
