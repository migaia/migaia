/**
 * How the console shows a refused request. The code picks a message from the console's own
 * translations; only a code the console does not know shows the service's fallback message. The
 * code and that message are read from `TS-Error-Code` and `TS-Error-Message`, so an answer whose
 * body is not the service's JSON still names its failure.
 */
import { TsHeader } from '@migaia/part-contract'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { runGovDeleteAsset } from '../metadata/effects/gov-delete-asset.ts'
import { localizeCatalogError } from '../metadata/helpers/error-messages.ts'
import { runCatalogMutation } from '../metadata/resources/catalog.ts'
import { tConsole } from '../metadata/messages/console.ts'

afterEach(() => {
  vi.unstubAllGlobals()
})

/** Store with the field writes effects use. */
class FieldStore {
  /** Current fields. */
  readonly fields: Record<string, unknown>
  /** Creates the store with `fields`. */
  constructor(fields: Record<string, unknown>) {
    this.fields = { ...fields }
  }
  /** Current fields. */
  get(): Record<string, unknown> {
    return this.fields
  }
  /** Writes one field. */
  setField(key: string, value: unknown): void {
    this.fields[key] = value
  }
}

describe('console error display', () => {
  it('shows its own text for a known code in the UI locale', () => {
    /** Refusal with a known code and English service text. */
    const refused = {
      ok: false,
      status: 403,
      error: { code: 'AUTH_FORBIDDEN', message: 'No access' }
    }
    expect(localizeCatalogError(refused, 'zh')).toBe(tConsole('zh', 'err.forbidden'))
  })

  it('has its own text for the codes the service and the console relay send', () => {
    /** Codes the service or the relay sends, with the console text each shows. */
    const expected = [
      ['CREDENTIALS_INVALID', 'err.invalidCredentials'],
      ['LOGIN_LOCKED', 'err.accountLocked'],
      ['AUTH_REQUIRED', 'err.unauthorized'],
      ['AUTH_FORBIDDEN', 'err.forbidden'],
      ['EMAIL_TAKEN', 'err.emailTaken'],
      ['RESET_LINK_INVALID', 'err.tokenInvalid'],
      ['INVITE_INVALID', 'err.tokenInvalid'],
      ['EMAIL_CHANGE_LINK_INVALID', 'err.tokenInvalid'],
      ['WORKSPACE_EXISTS', 'err.workspaceExists'],
      ['PROJECT_EXISTS', 'err.projectExists'],
      ['SCOPE_NOT_FOUND', 'err.scopeNotFound'],
      ['BUILD_FAILED', 'err.buildFailed'],
      ['RATE_LIMITED', 'err.rateLimited'],
      ['CONSOLE_ORIGIN_REJECTED', 'err.forbidden'],
      ['CONSOLE_UPSTREAM_UNAVAILABLE', 'err.upstreamUnavailable']
    ] as const
    // Fixed table of fifteen codes.
    for (const [code, key] of expected) {
      /** Refusal naming `code` with English service text. */
      const refused = { ok: false, status: 400, error: { code, message: 'English text' } }
      expect(localizeCatalogError(refused, 'zh'), code).toBe(tConsole('zh', key))
    }
  })

  it('shows the fallback message for a code it does not know', () => {
    /** Refusal with a code the console has no text for. */
    const refused = {
      ok: false,
      status: 409,
      error: { code: 'PRESET_IN_USE', message: 'Preset is used by 2 projects' }
    }
    expect(localizeCatalogError(refused, 'zh')).toBe('Preset is used by 2 projects')
  })

  it('names the code when an unknown failure has no message', () => {
    /** Refusal with an unknown code and no text. */
    const refused = { ok: false, status: 409, error: { code: 'PRESET_IN_USE' } }
    expect(localizeCatalogError(refused, 'en')).toBe(
      tConsole('en', 'err.genericWithCode').replace('{code}', 'PRESET_IN_USE')
    )
  })

  it('reads the code and the fallback message from the TS headers of a refusal', async () => {
    vi.stubGlobal(
      'fetch',
      async () =>
        new Response('busy', {
          status: 409,
          headers: {
            [TsHeader.errorCode]: 'PROJECT_REVISION_CONFLICT',
            [TsHeader.errorMessage]: 'Revision%20moved%20to%203'
          }
        })
    )
    /** Mutation result of the refused call. */
    const result = (await runCatalogMutation({ path: '/api/t/acme/presets', payload: {} })) as {
      readonly ok: boolean
      readonly error: { readonly code: string; readonly message: string }
    }
    expect(result.ok).toBe(false)
    expect(result.error).toEqual({
      code: 'PROJECT_REVISION_CONFLICT',
      message: 'Revision moved to 3'
    })
  })

  it('shows a governance refusal in the UI locale, not the service text', async () => {
    /** Session store of the console. */
    const session = new FieldStore({ locale: 'zh', activeTenant: 'acme' })
    await runGovDeleteAsset({
      detail: { value: 'theme:brand' },
      stores: { session, ui: new FieldStore({}), catalog: new FieldStore({}) },
      resources: {
        catalog: {
          mutate: async () => ({
            ok: false,
            status: 403,
            error: { code: 'AUTH_FORBIDDEN', message: 'No access' }
          }),
          governance: async () => []
        }
      }
    })
    expect(session.fields.errorMessage).toBe(tConsole('zh', 'err.forbidden'))
  })
})
