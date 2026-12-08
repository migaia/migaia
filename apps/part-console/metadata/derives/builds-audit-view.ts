/** Reactive derivation for the Builds & Environments list page. */
import { defineDerive, normalizeUiLocale } from '@migaia/part-host'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import { formatRelativeTime, shortBuildToken } from '../helpers/format.ts'
import { tConsole } from '../messages/console.ts'

/** Coerces an unknown store field to a readonly record array. */
function asRecords(raw: unknown): readonly Record<string, unknown>[] {
  return Array.isArray(raw) ? (raw as readonly Record<string, unknown>[]) : []
}

/** Formats a build identifier into a short human-readable token (`#12` or 8-char prefix). */
function shortBuildId(rawId: unknown, index: number): string {
  if (typeof rawId !== 'string' || rawId.trim() === '') return `#${index + 1}`
  const trimmed = rawId.trim()
  if (/^#?\d+$/.test(trimmed)) return trimmed.startsWith('#') ? trimmed : `#${trimmed}`
  return trimmed.length > 10 ? shortBuildToken(trimmed) : trimmed
}

/** Environments serving a build (`envs` from the build list), localized and joined; none says so. */
function localizeEnvs(raw: unknown, locale: string): string {
  /** Environment names. */
  const envs = Array.isArray(raw) ? (raw as readonly unknown[]) : []
  if (envs.length === 0) return tConsole(locale, 'builds.envNone')
  return envs
    .map((v) =>
      v === 'prod'
        ? tConsole(locale, 'builds.envProd')
        : v === 'dev'
          ? tConsole(locale, 'builds.envDev')
          : tConsole(locale, 'builds.envStaging')
    )
    .join(tConsole(locale, 'gov.listSeparator'))
}

/** Localizes build status tokens (`succeeded`/`failed`/`running`/`queued`). */
function localizeBuildStatus(raw: unknown, locale: string): string {
  const v = typeof raw === 'string' ? raw.toLowerCase() : 'succeeded'
  if (v === 'failed' || v === 'error') return tConsole(locale, 'builds.statusFailed')
  if (v === 'running' || v === 'building') return tConsole(locale, 'builds.statusRunning')
  if (v === 'queued' || v === 'pending') return tConsole(locale, 'builds.statusQueued')
  return tConsole(locale, 'builds.statusSucceeded')
}

/** Computes Builds table rows, columns, and staged app link for `builds-envs`. */
export function computeBuildsAuditView(stores: {
  readonly session: Record<string, unknown>
  readonly ui: Record<string, unknown>
  readonly catalog: Record<string, unknown>
}) {
  const locale = normalizeUiLocale(stores.session.locale, CONSOLE_DEFAULT_LOCALE)
  const query = String(stores.ui.searchQuery ?? '')
    .trim()
    .toLowerCase()
  const c = stores.catalog
  const rawBuilds = asRecords(c.builds)
  const buildRows = rawBuilds
    .map((b, i) => ({
      id: typeof b.id === 'string' ? b.id : `build-${i}`,
      shortId: shortBuildId(b.id, i),
      env: localizeEnvs(b.envs, locale),
      status: localizeBuildStatus(b.status, locale),
      rawStatus: typeof b.status === 'string' ? b.status.toLowerCase() : 'succeeded',
      logs: tConsole(locale, 'builds.logsAction'),
      createdAt: formatRelativeTime((b.createdAt ?? b.at) as string | number | undefined, locale)
        .relative
    }))
    .filter(
      (r) =>
        query === '' ||
        r.id.toLowerCase().includes(query) ||
        r.shortId.toLowerCase().includes(query) ||
        r.env.toLowerCase().includes(query)
    )
  const hasSucceededBuild = rawBuilds.some((b) => {
    const st = typeof b.status === 'string' ? b.status.toLowerCase() : ''
    return st === 'succeeded' || st === 'success'
  })
  const rawStagedUrl = rawBuilds.find(
    (b) => typeof b.stagedUrl === 'string' && b.stagedUrl.trim() !== ''
  )?.stagedUrl
  const tenant = String(stores.session.activeTenant ?? '')
  const workspace = String(stores.session.activeWorkspace ?? '')
  const project = String(stores.session.activeProject ?? '')
  const resolvedStaged =
    typeof rawStagedUrl === 'string' && rawStagedUrl.trim() !== ''
      ? rawStagedUrl.startsWith('/api/')
        ? rawStagedUrl
        : `/api${rawStagedUrl.startsWith('/') ? rawStagedUrl : `/${rawStagedUrl}`}`
      : hasSucceededBuild && tenant !== '' && workspace !== '' && project !== ''
        ? `/api/t/${encodeURIComponent(tenant)}/w/${encodeURIComponent(workspace)}/p/${encodeURIComponent(project)}/envs/staging/`
        : ''
  const stagedAppHref =
    resolvedStaged !== '' && !resolvedStaged.endsWith('/') ? `${resolvedStaged}/` : resolvedStaged
  return {
    buildRows,
    hasBuilds: buildRows.length > 0,
    isEmptyBuilds: buildRows.length === 0,
    hasSucceededBuild,
    noSucceededBuild: !hasSucceededBuild,
    stagedAppHref,
    hasStagedApp: stagedAppHref !== '',
    buildsLoading: c.buildsStatus === 'loading'
  }
}

export default defineDerive({
  reads: ['session', 'ui', 'catalog'],
  compute: 'computeBuildsAuditView'
})
