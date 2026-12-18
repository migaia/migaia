/**
 * Mints a one-time editor launch ticket via `editor.launch` and opens `part-editor` (Cloud or
 * Local).
 */
import { defineEffect, normalizeUiLocale } from '@migaia/part-host'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import { routeCoordsFromLocation, type IMutableStore } from '../helpers/action-utils.ts'
import { localizeCatalogError, type ICatalogErrorEnvelope } from '../helpers/error-messages.ts'
import { tConsole } from '../messages/console.ts'

type ICtx = {
  readonly detail?: {
    readonly project?: string
    readonly mode?: 'local' | 'cloud'
    /** Address of the item the editor opens first. */
    readonly open?: string
  }
  readonly stores: { readonly session: IMutableStore; readonly catalog?: IMutableStore }
  readonly resources: {
    readonly catalog: {
      mutate(a: {
        readonly path: string
        readonly payload: Readonly<Record<string, unknown>>
      }): Promise<unknown>
    }
  }
  readonly raise?: (code: string, params?: Readonly<Record<string, unknown>>) => never
  readonly signal?: AbortSignal
}

/**
 * Calls `editor.launch` and appends `mode=local&devOrigin=...&folderPath=...` when launching in
 * Local mode.
 */
export async function runOpenEditor(ctx: ICtx): Promise<void> {
  const s = ctx.stores.session.get()
  const locale = normalizeUiLocale(s.locale, CONSOLE_DEFAULT_LOCALE)
  const coords = routeCoordsFromLocation()
  const tenant = String(coords.tenant || s.activeTenant || '')
  const workspace = String(coords.workspace || s.activeWorkspace || '')
  const targetProject = String(
    ctx.detail?.project ?? (coords.project || s.activeProject || '')
  ).trim()
  if (tenant === '' || workspace === '' || targetProject === '') return
  const res = (await ctx.resources.catalog.mutate({
    path: `/api/t/${encodeURIComponent(tenant)}/w/${encodeURIComponent(workspace)}/cmd/editor.launch`,
    payload: { project: targetProject }
  })) as (ICatalogErrorEnvelope & { readonly output?: { readonly url?: string } }) | undefined
  let url = res?.output?.url
  if (res?.ok !== true || typeof url !== 'string' || url === '') {
    ctx.stores.session.setField(
      'errorMessage',
      localizeCatalogError(res, locale) ?? tConsole(locale, 'project.openEditorError')
    )
    return
  }
  const parsed = new URL(url, globalThis.location?.origin ?? 'http://127.0.0.1')
  parsed.searchParams.set('lang', locale)
  if (ctx.detail?.open) parsed.searchParams.set('open', ctx.detail.open)
  if (ctx.detail?.mode === 'local') {
    const devSessions = ctx.stores.catalog?.get().devSessions as
      | { readonly mine?: { readonly origin?: string; readonly folderPath?: string } }
      | null
      | undefined
    const mine = devSessions?.mine
    if (mine?.origin) {
      parsed.searchParams.set('mode', 'local')
      parsed.searchParams.set('devOrigin', mine.origin)
      if (mine.folderPath) parsed.searchParams.set('folderPath', mine.folderPath)
    }
  }
  url = parsed.toString()
  if (typeof globalThis.location === 'object') globalThis.location.assign(url)
}

export default defineEffect({
  run: 'runOpenEditor',
  reads: ['session', 'catalog'],
  writes: ['session'],
  resources: ['catalog'],
  input: 'console-action-input',
  result: 'action-result'
})
