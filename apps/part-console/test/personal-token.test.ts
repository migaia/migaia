/**
 * Issuing a personal access token from the profile page: the request goes to the tenant the user
 * last worked in (the profile page has no tenant in its route), carries the service contract fields
 * (`label`, `access`, `expiresInDays`), and the returned secret is kept for the page to show once.
 * Without any known tenant nothing is sent and the user sees why.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { runAuthCreatePat } from '../metadata/effects/auth-create-pat.ts'

/** Mutation request the effect sends. */
type IMutation = { readonly path: string; readonly payload: Readonly<Record<string, unknown>> }

/** Original `localStorage` restored after each test. */
const originalStorage = globalThis.localStorage

afterEach(() => {
  Object.defineProperty(globalThis, 'localStorage', { value: originalStorage, configurable: true })
})

/** Installs a `localStorage` holding `entries`. */
function storage(entries: Record<string, string>): void {
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => entries[key] ?? null,
      setItem: (key: string, value: string) => {
        entries[key] = value
      },
      removeItem: (key: string) => {
        delete entries[key]
      }
    }
  })
}

/** Store handle over a plain record. */
function store(state: Record<string, unknown>) {
  return {
    get: () => state,
    setField: (key: string, value: unknown) => {
      state[key] = value
    }
  }
}

/** Runs the effect with the given states; returns the sent mutations. */
async function run(
  session: Record<string, unknown>,
  forms: Record<string, unknown>,
  answer: unknown
): Promise<IMutation[]> {
  /** Sent mutations. */
  const sent: IMutation[] = []
  await runAuthCreatePat({
    stores: { session: store(session), forms: store(forms) },
    resources: {
      catalog: {
        mutate: async (args: IMutation) => {
          sent.push(args)
          return answer
        }
      }
    }
  })
  return sent
}

describe('profile personal token', () => {
  it('issues a token for the last tenant with the contract fields and keeps the secret', async () => {
    storage({ 'tianshu:last-tenant': 'acme' })
    /** Session without an active tenant, as on a fresh load of `/me`. */
    const session: Record<string, unknown> = { activeTenant: '', locale: 'en' }
    /** Form values. */
    const forms: Record<string, unknown> = { tokenName: 'agent', tokenAccess: 'write' }
    /** Sent requests. */
    const sent = await run(session, forms, {
      output: { id: 'tok1', token: 'secret-value', expiresInSeconds: 2592000 }
    })
    expect(sent).toHaveLength(1)
    expect(sent[0]?.path).toBe('/api/t/acme/cmd/auth.createPersonalToken')
    expect(sent[0]?.payload).toEqual({ label: 'agent', access: 'write', expiresInDays: 30 })
    expect(forms.createdToken).toBe('secret-value')
    expect(forms.createdTokenId).toBe('tok1')
    expect(forms.tokenName).toBe('')
    expect(session.errorMessage).toBe('')
  })

  it('sends nothing and explains when no tenant is known', async () => {
    storage({})
    /** Session without a tenant. */
    const session: Record<string, unknown> = { activeTenant: '', locale: 'en' }
    /** Sent requests. */
    const sent = await run(session, { tokenName: 'agent', tokenAccess: 'read' }, {})
    expect(sent).toEqual([])
    expect(String(session.errorMessage)).not.toBe('')
  })
})
