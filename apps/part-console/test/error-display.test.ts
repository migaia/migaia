/**
 * How the console shows a refused request. The code picks a message from the console's own
 * translations; only a code the console does not know shows the service's fallback message. The
 * code and that message are read from `TS-Error-Code` and `TS-Error-Message`, so an answer whose
 * body is not the service's JSON still names its failure.
 */
import { TsHeader } from '@migaia/part-contract'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { localizeCatalogError } from '../metadata/helpers/error-messages.ts'
import { runCatalogMutation } from '../metadata/resources/catalog.ts'
import { tConsole } from '../metadata/messages/console.ts'

afterEach(() => {
  vi.unstubAllGlobals()
})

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
      ['COMMAND_AGENT_FORBIDDEN', 'err.forbidden'],
      ['PROVENANCE_FORBIDDEN', 'err.forbidden'],
      ['ORIGIN_REJECTED', 'err.forbidden'],
      ['CONSOLE_ORIGIN_REJECTED', 'err.forbidden'],
      ['EMAIL_TAKEN', 'err.emailTaken'],
      ['RESET_LINK_INVALID', 'err.tokenInvalid'],
      ['INVITE_INVALID', 'err.tokenInvalid'],
      ['EMAIL_CHANGE_LINK_INVALID', 'err.tokenInvalid'],
      ['TICKET_INVALID', 'err.tokenInvalid'],
      ['INVITE_EMAIL_MISMATCH', 'err.inviteEmailMismatch'],
      ['INVITE_PENDING', 'err.invitePending'],
      ['MEMBER_EXISTS', 'err.memberExists'],
      ['MEMBER_NOT_FOUND', 'err.memberNotFound'],
      ['LAST_OWNER', 'err.lastOwner'],
      ['AVATAR_INVALID', 'err.avatarInvalid'],
      ['MAILER_UNAVAILABLE', 'err.mailerUnavailable'],
      ['LINK_CODE_EXPIRED', 'err.tokenInvalid'],
      ['LINK_CODE_CONSUMED', 'err.linkCodeConsumed'],
      ['TENANT_NOT_EMPTY', 'err.tenantNotEmpty'],
      ['WORKSPACE_NOT_EMPTY', 'err.workspaceNotEmpty'],
      ['TENANT_PERSONAL', 'err.tenantPersonal'],
      ['WORKSPACE_EXISTS', 'err.workspaceExists'],
      ['WORKSPACE_DELETED', 'err.workspaceDeleted'],
      ['SCOPE_NOT_FOUND', 'err.scopeNotFound'],
      ['RATE_LIMITED', 'err.rateLimited'],
      ['COMMAND_INPUT_INVALID', 'err.inputInvalid'],
      ['REQUEST_INVALID', 'err.inputInvalid'],
      ['GRANT_INVALID', 'err.inputInvalid'],
      ['ROLE_INVALID', 'err.inputInvalid'],
      ['PRINCIPAL_KIND_INVALID', 'err.inputInvalid'],
      ['VERSION_NOTE_INVALID', 'err.inputInvalid'],
      ['MATERIAL_ID_INVALID', 'err.inputInvalid'],
      ['PROJECT_EXISTS', 'err.projectExists'],
      ['PROJECT_ARCHIVED', 'err.projectArchived'],
      ['VERSION_CONFLICT', 'err.changedElsewhere'],
      ['PROJECT_REVISION_CONFLICT', 'err.changedElsewhere'],
      ['COMMAND_DEADLINE', 'err.timeout'],
      ['ARTIFACT_NOT_FOUND', 'err.itemGone'],
      ['ASSET_NOT_FOUND', 'err.itemGone'],
      ['MATERIAL_NOT_FOUND', 'err.itemGone'],
      ['VERSION_NOT_FOUND', 'err.itemGone'],
      ['VERSION_LABEL_TAKEN', 'err.versionLabelTaken'],
      ['MATERIAL_EXISTS', 'err.materialExists'],
      ['MANIFEST_MISSING', 'err.manifestMissing'],
      ['PUBLISH_REJECTED', 'err.publishRejected'],
      ['RULE_LOCKED', 'err.ruleLocked'],
      ['RESOURCE_IMPORT_REJECTED', 'err.resourceImportRejected'],
      ['ASSET_TYPE_UNSUPPORTED', 'err.assetTypeUnsupported'],
      ['ASSET_TOO_LARGE', 'err.assetTooLarge'],
      ['PROJECT_CHECK_FAILED', 'err.projectCheckFailed'],
      ['COPY_FAILED', 'err.copyFailed'],
      ['ENV_UNPUBLISHED', 'err.envUnpublished'],
      ['ENV_NO_PREVIOUS_BUILD', 'err.envNoPreviousBuild'],
      ['BUILD_FAILED', 'err.buildFailed'],
      ['CONSOLE_UPSTREAM_UNAVAILABLE', 'err.upstreamUnavailable']
    ] as const
    // Fixed table of 57 codes.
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
})
