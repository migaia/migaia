/** Validates dialog title and slug before submitting creation/copy. */
import { defineEffect, normalizeUiLocale } from '@migaia/part-host'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import { focusFieldById, type IMutableStore } from '../helpers/action-utils.ts'
import { deriveSlugFromTitle, SLUG_PATTERN } from '../helpers/nav.ts'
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

/** Validates `forms.copyTargetTitle` and `forms.copyTargetProject`. */
export async function runValidateCopy(ctx: ICtx): Promise<void> {
  const locale = normalizeUiLocale(ctx.stores.session.get().locale, CONSOLE_DEFAULT_LOCALE)
  const f = ctx.stores.forms.get()
  const title = String(f.copyTargetTitle ?? '').trim()
  const targetWs = String(f.copyTargetWorkspace ?? '').trim()
  const slug =
    String(f.copyTargetProject ?? '').trim() ||
    (title !== '' ? deriveSlugFromTitle(title, 'copy') : '')
  if (targetWs === '') {
    ctx.stores.ui.setField('dialogWorkspaceError', tConsole(locale, 'project.copyNoWorkspace'))
    return
  }
  if (title === '') {
    ctx.stores.ui.setField('dialogNameError', tConsole(locale, 'project.nameRequired'))
    focusFieldById('copy-proj-title')
    return
  }
  if (!SLUG_PATTERN.test(slug)) {
    ctx.stores.ui.setField('dialogSlugError', tConsole(locale, 'project.errInvalidSlug'))
    focusFieldById('copy-proj-slug')
    return
  }
  ctx.stores.ui.setField('dialogNameError', '')
  ctx.stores.ui.setField('dialogSlugError', '')
  ctx.stores.ui.setField('dialogWorkspaceError', '')
  ctx.stores.forms.setField('copyTargetProject', slug)
}

export default defineEffect({
  run: 'runValidateCopy',
  reads: ['session', 'forms'],
  writes: ['ui', 'forms']
})
