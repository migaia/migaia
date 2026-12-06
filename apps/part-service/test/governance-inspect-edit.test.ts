/**
 * `governance.inspectSource` with an `edit`: the Material Center's structured tables change one
 * text of the draft (a token value, a message, an error message) and the service answers the
 * rewritten source with its metadata, so the table and the source tab stay in step. Nothing is
 * stored; a bad path is a coded input refusal.
 */
import { describe, expect, test } from 'vitest'
import { IdentityHeader } from '../src/text.ts'
import { Harness } from './identity/harness.ts'

/** Messages draft. */
const SOURCE = `import { defineMessages } from '@migaia/part-host'

export default defineMessages({
  defaultLocale: 'zh',
  locales: {
    zh: { title: '示例标题' },
    en: { title: 'Sample title' }
  }
})
`

/** Signs up an owner and answers its session and tenant. */
async function owner(h: Harness): Promise<{ readonly session: string; readonly tenant: string }> {
  /** Signup answer. */
  const signup = await h.call('auth.signup', {
    email: 'inspect-owner@acme.test',
    displayName: 'Inspect Owner',
    password: 'strong-password-1234'
  })
  /** Owner session. */
  const session = signup.headers.get(IdentityHeader.sessionSet)!
  /** Identity snapshot. */
  const me = await h.call('auth.me', {}, { session })
  return { session, tenant: (me.body.output as { tenants: { id: string }[] }).tenants[0]!.id }
}

describe('governance inspect with an edit', () => {
  test('answers the rewritten source and its metadata, and refuses a missing path', async () => {
    /** In-process catalog. */
    const h = await Harness.open({ catalogFacts: true })
    try {
      /** Owner. */
      const o = await owner(h)
      /** Edit of the English title. */
      const edited = await h.call(
        'governance.inspectSource',
        { source: SOURCE, edit: { path: ['locales', 'en', 'title'], value: 'Shop title' } },
        o
      )
      expect(edited.status).toBe(200)
      expect(edited.body.output.source).toBe(SOURCE.replace("'Sample title'", "'Shop title'"))
      expect(edited.body.output.metadata.locales.en).toEqual({ title: 'Shop title' })

      /** Edit of a row the draft does not have. */
      const missing = await h.call(
        'governance.inspectSource',
        { source: SOURCE, edit: { path: ['locales', 'fr', 'title'], value: 'x' } },
        o
      )
      expect(missing.status).toBe(422)
      expect(missing.body.error?.code).toBe('COMMAND_INPUT_INVALID')
    } finally {
      await h.close()
    }
  })
})
