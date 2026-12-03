/** Opens the build log viewer modal for a clicked build row, fetching server logs when available. */
import { defineEffect, normalizeUiLocale } from '@migaia/part-host'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import { routeCoordsFromLocation, type IMutableStore } from '../helpers/action-utils.ts'
import { tConsole } from '../messages/console.ts'

type ICtx = {
  readonly detail?: {
    readonly row?: Readonly<Record<string, unknown>>
    readonly id?: string
  }
  readonly stores: {
    readonly session: IMutableStore
    readonly ui: IMutableStore
    readonly catalog: IMutableStore
  }
  readonly resources?: Readonly<Record<string, unknown>>
  readonly raise?: (code: string, params?: Readonly<Record<string, unknown>>) => never
  readonly signal?: AbortSignal
}

/** Loads and displays the log output for the selected build row. */
export async function runOpenBuildLog(ctx: ICtx): Promise<void> {
  const s = ctx.stores.session.get()
  const locale = normalizeUiLocale(s.locale, CONSOLE_DEFAULT_LOCALE)
  const row = ctx.detail?.row ?? {}
  const buildId = String(ctx.detail?.id ?? row.id ?? '').trim()
  const shortId = String(row.shortId ?? buildId)
  const rawBuilds = Array.isArray(ctx.stores.catalog.get().builds)
    ? (ctx.stores.catalog.get().builds as readonly Record<string, unknown>[])
    : []
  const matched = rawBuilds.find((b) => String(b.id ?? '') === buildId)
  const inlineLog =
    Array.isArray(matched?.logs) && matched.logs.length > 0
      ? matched.logs.map((line) => String(line)).join('\n')
      : typeof matched?.logs === 'string' && matched.logs.trim() !== ''
        ? matched.logs
        : typeof matched?.log === 'string' && matched.log.trim() !== ''
          ? matched.log
          : typeof matched?.error === 'string' && matched.error.trim() !== ''
            ? matched.error
            : Array.isArray(matched?.findings) && matched.findings.length > 0
              ? matched.findings
                  .map((f) => {
                    const rec = f as Record<string, unknown>
                    return `[${String(rec.code ?? 'CHECK')}] ${String(rec.message ?? '')}`
                  })
                  .join('\n')
              : ''

  ctx.stores.ui.setField('selectedBuildId', buildId)
  ctx.stores.ui.setField('buildLogTitle', `${tConsole(locale, 'builds.logsAction')} · ${shortId}`)
  ctx.stores.ui.setField('buildLogText', inlineLog || tConsole(locale, 'builds.logsLoading'))
  ctx.stores.ui.setField('buildLogOpen', true)

  const coords = routeCoordsFromLocation()
  const tenant = String(coords.tenant || s.activeTenant || '')
  const workspace = String(coords.workspace || s.activeWorkspace || '')
  const project = String(coords.project || s.activeProject || '')
  if (tenant === '' || workspace === '' || project === '' || buildId === '') return
  try {
    const res = await fetch(
      `/api/t/${encodeURIComponent(tenant)}/w/${encodeURIComponent(workspace)}/p/${encodeURIComponent(project)}/builds/${encodeURIComponent(buildId)}/log`,
      { credentials: 'include' }
    )
    if (res.ok) {
      const text = (await res.text()).trim()
      if (text !== '') {
        ctx.stores.ui.setField('buildLogText', text)
        return
      }
    }
  } catch {
    // Keep inline log fallback.
  }
  if (inlineLog === '') {
    ctx.stores.ui.setField('buildLogText', tConsole(locale, 'builds.logsEmpty'))
  }
}

export default defineEffect({
  run: 'runOpenBuildLog',
  reads: ['session', 'catalog'],
  writes: ['ui']
})
