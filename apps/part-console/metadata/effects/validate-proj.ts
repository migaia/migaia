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

/** Validates `forms.newProjectTitle` and `forms.newProjectId`. */
export async function runValidateProj(ctx: ICtx): Promise<void> {
  const locale = ctx.stores.session.get().locale === 'en' ? 'en' : 'zh'
  const f = ctx.stores.forms.get()
  const title = String(f.newProjectTitle ?? '').trim()
  const slug =
    String(f.newProjectId ?? '').trim() || (title !== '' ? deriveSlugFromTitle(title, 'proj') : '')
  if (title === '') {
    writeField(ctx.stores.ui, 'dialogNameError', tConsole(locale, 'project.nameRequired'))
    focusFieldById('create-proj-name')
    return
  }
  if (!SLUG_PATTERN.test(slug)) {
    writeField(ctx.stores.ui, 'dialogSlugError', tConsole(locale, 'project.errInvalidSlug'))
    writeField(ctx.stores.ui, 'advancedSlugOpen', true)
    focusFieldById('create-proj-slug')
    return
  }
  writeField(ctx.stores.forms, 'newProjectId', slug)
}

export default defineEffect({
  run: 'runValidateProj',
  reads: ['session', 'forms'],
  writes: ['ui', 'forms']
})
