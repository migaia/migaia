/** Validates dialog title and slug before submitting creation/copy. */
import { defineEffect, normalizeUiLocale } from '@migaia/part-host'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import {
  focusFieldById,
  routeCoordsFromLocation,
  type IMutableStore
} from '../helpers/action-utils.ts'
import { deriveSlugFromTitle, SLUG_PATTERN } from '../helpers/nav.ts'
import { tConsole } from '../messages/console.ts'
import {
  NEW_WORKSPACE,
  resolveWizardWorkspace,
  workspaceIdsOf
} from '../helpers/wizard-workspace.ts'

type ICtx = {
  readonly stores: {
    readonly session: IMutableStore
    readonly ui: IMutableStore
    readonly forms: IMutableStore
    readonly catalog: IMutableStore
  }
  readonly detail?: Readonly<Record<string, unknown>>
  readonly resources?: Readonly<Record<string, unknown>>
  readonly raise?: (code: string, params?: Readonly<Record<string, unknown>>) => never
  readonly signal?: AbortSignal
}

/** Validates `forms.newProjectTitle` and `forms.newProjectId`. */
export async function runValidateProj(ctx: ICtx): Promise<void> {
  const locale = normalizeUiLocale(ctx.stores.session.get().locale, CONSOLE_DEFAULT_LOCALE)
  const f = ctx.stores.forms.get()
  const title = String(f.newProjectTitle ?? '').trim()
  const slug =
    String(f.newProjectId ?? '').trim() || (title !== '' ? deriveSlugFromTitle(title, 'proj') : '')
  if (title === '') {
    ctx.stores.ui.setField('createProjStep', 1)
    ctx.stores.ui.setField('dialogNameError', tConsole(locale, 'project.nameRequired'))
    focusFieldById('create-proj-name')
    return
  }
  if (!SLUG_PATTERN.test(slug)) {
    ctx.stores.ui.setField('createProjStep', 1)
    ctx.stores.ui.setField('dialogSlugError', tConsole(locale, 'project.errInvalidSlug'))
    ctx.stores.ui.setField('advancedSlugOpen', true)
    focusFieldById('create-proj-slug')
    return
  }
  ctx.stores.ui.setField('dialogNameError', '')
  ctx.stores.ui.setField('dialogSlugError', '')
  ctx.stores.forms.setField('newProjectId', slug)
  validateNewWorkspace(ctx, locale)
}

/**
 * When the wizard creates its workspace too, requires that workspace's name and a valid identifier
 * (derived from the name when left empty), returning to step 1 with the field error otherwise.
 */
function validateNewWorkspace(ctx: ICtx, locale: string): void {
  /** Form values. */
  const f = ctx.stores.forms.get()
  /** Chosen workspace target. */
  const target = resolveWizardWorkspace(
    f.newProjectWorkspace,
    routeCoordsFromLocation().workspace,
    workspaceIdsOf(ctx.stores.catalog.get().workspaces)
  )
  if (target !== NEW_WORKSPACE) return
  /** New workspace name. */
  const title = String(f.newProjectWorkspaceTitle ?? '').trim()
  /** New workspace identifier. */
  const slug =
    String(f.newProjectWorkspaceId ?? '').trim() ||
    (title !== '' ? deriveSlugFromTitle(title, 'ws') : '')
  if (title === '') {
    ctx.stores.ui.setField('createProjStep', 1)
    ctx.stores.ui.setField('dialogWsNameError', tConsole(locale, 'workspace.nameRequired'))
    focusFieldById('create-proj-new-ws-name')
    return
  }
  if (!SLUG_PATTERN.test(slug)) {
    ctx.stores.ui.setField('createProjStep', 1)
    ctx.stores.ui.setField('dialogWsSlugError', tConsole(locale, 'workspace.slugInvalid'))
    focusFieldById('create-proj-new-ws-slug')
    return
  }
  ctx.stores.ui.setField('dialogWsNameError', '')
  ctx.stores.ui.setField('dialogWsSlugError', '')
  ctx.stores.forms.setField('newProjectWorkspaceId', slug)
}

export default defineEffect({
  run: 'runValidateProj',
  reads: ['session', 'forms', 'catalog'],
  writes: ['ui', 'forms']
})
