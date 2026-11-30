/** Validates dialog title and slug before submitting creation/copy. */
import { defineEffect } from '@migaia/part-host'
import { focusFieldById, writeField, type IMutableStore } from '../helpers/action-utils.ts'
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

/** Validates `forms.newWorkspaceTitle` and `forms.newWorkspaceId`. */
export async function runValidateWs(ctx: ICtx): Promise<void> {
  const locale = ctx.stores.session.get().locale === 'en' ? 'en' : 'zh'
  const f = ctx.stores.forms.get()
  const title = String(f.newWorkspaceTitle ?? '').trim()
  const slug =
    String(f.newWorkspaceId ?? '').trim() || (title !== '' ? deriveSlugFromTitle(title, 'ws') : '')
  if (title === '') {
    writeField(ctx.stores.ui, 'dialogNameError', tConsole(locale, 'workspace.nameRequired'))
    focusFieldById('create-ws-name')
    return
  }
  if (!SLUG_PATTERN.test(slug)) {
    writeField(ctx.stores.ui, 'dialogSlugError', tConsole(locale, 'workspace.slugInvalid'))
    writeField(ctx.stores.ui, 'advancedSlugOpen', true)
    focusFieldById('create-ws-slug')
    return
  }
  writeField(ctx.stores.forms, 'newWorkspaceId', slug)
}

export default defineEffect({
  run: 'runValidateWs',
  reads: ['session', 'forms'],
  writes: ['ui', 'forms']
})
