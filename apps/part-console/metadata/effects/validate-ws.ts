/** Validates dialog title and slug before submitting creation/copy. */
import { defineEffect, normalizeUiLocale } from '@migaia/part-host'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import { focusFieldById, type IMutableStore } from '../helpers/action-utils.ts'
import { deriveSlugFromTitle, SLUG_PATTERN } from '../helpers/nav.ts'
import { NPM_SCOPE_PATTERN } from '../helpers/wizard-rows.ts'
import { tConsole } from '../messages/console.ts'

type ICtx = {
  readonly stores: {
    readonly session: IMutableStore
    readonly ui: IMutableStore
    readonly forms: IMutableStore
  }
  readonly detail?: Readonly<Record<string, unknown>>
  readonly resources?: Readonly<Record<string, unknown>>
  readonly raise?: (code: string, params?: Readonly<Record<string, unknown>>) => never
  readonly signal?: AbortSignal
}

/** Validates `forms.newWorkspaceTitle` and `forms.newWorkspaceId`. */
export async function runValidateWs(ctx: ICtx): Promise<{ readonly ok: boolean }> {
  const locale = normalizeUiLocale(ctx.stores.session.get().locale, CONSOLE_DEFAULT_LOCALE)
  const f = ctx.stores.forms.get()
  const title = String(f.newWorkspaceTitle ?? '').trim()
  const slug =
    String(f.newWorkspaceId ?? '').trim() || (title !== '' ? deriveSlugFromTitle(title, 'ws') : '')
  if (title === '') {
    ctx.stores.ui.setField('dialogNameError', tConsole(locale, 'workspace.nameRequired'))
    focusFieldById('create-ws-name')
    return { ok: false }
  }
  if (!SLUG_PATTERN.test(slug)) {
    ctx.stores.ui.setField('dialogSlugError', tConsole(locale, 'workspace.slugInvalid'))
    ctx.stores.ui.setField('advancedSlugOpen', true)
    focusFieldById('create-ws-slug')
    return { ok: false }
  }
  /** Npm scope of a monorepo workspace: the typed one without its `@`, else the workspace id. */
  const scope =
    String(f.newWorkspaceScope ?? '')
      .trim()
      .replace(/^@+/, '') || slug
  if (f.newWorkspaceMonorepo === true && !NPM_SCOPE_PATTERN.test(scope)) {
    ctx.stores.ui.setField('dialogScopeError', tConsole(locale, 'workspace.scopeInvalid'))
    focusFieldById('create-ws-scope')
    return { ok: false }
  }
  ctx.stores.ui.setField('dialogNameError', '')
  ctx.stores.ui.setField('dialogSlugError', '')
  ctx.stores.ui.setField('dialogScopeError', '')
  ctx.stores.forms.setField('newWorkspaceId', slug)
  return { ok: true }
}

export default defineEffect({
  run: 'runValidateWs',
  reads: ['session', 'forms'],
  writes: ['ui', 'forms'],
  result: 'action-result'
})
