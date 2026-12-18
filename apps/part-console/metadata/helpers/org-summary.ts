/** Pure helper building Org Overview Material Inheritance Matrix rows from `orgSummary.matrix`. */
import { defineHelper } from '@migaia/part-host'
import { isActivityEntry } from './audit-verbs.ts'
import { govKindLabel } from './gov-labels.ts'
import { matrixTargets, type IMatrixPlace } from './matrix-targets.ts'
import { tConsole } from '../messages/console.ts'

/** Projects one raw org-summary kind record into a display row. */
function projectOrgMatrixRow(
  k: Record<string, unknown>,
  i: number,
  locale: string,
  place: IMatrixPlace
) {
  const kindId = String(k.kind ?? `kind-${i}`)
  const using = Number(k.usingProjects ?? k.totalProjects ?? 0)
  const synced = Number(k.syncedProjects ?? k.inSyncCount ?? 0)
  const syncLabel =
    typeof k.syncLabel === 'string' && k.syncLabel !== ''
      ? k.syncLabel
      : using > 0
        ? `${synced}/${using}`
        : '—'
  return {
    id: kindId,
    kind: govKindLabel(locale, kindId),
    orgDefined: String(k.orgCount ?? 0),
    wsOverrides: String(k.wsOverrideCount ?? 0),
    projOverrides: String(k.projOverrideCount ?? 0),
    syncLabel,
    ...matrixTargets(place, kindId)
  }
}

/** Builds Material Inheritance Matrix rows strictly from `catalog.orgSummary.matrix`. */
export function buildOrgMatrix(orgSummary: unknown, locale: string, place: IMatrixPlace) {
  const rec = orgSummary as
    | {
        readonly matrix?: readonly Record<string, unknown>[]
        readonly kinds?: readonly Record<string, unknown>[]
      }
    | null
    | undefined
  const raw = Array.isArray(rec?.matrix) ? rec.matrix : Array.isArray(rec?.kinds) ? rec.kinds : null
  if (raw === null || raw.length === 0) {
    return {
      rows: [
        {
          id: 'unavailable',
          kind: tConsole(locale, 'org.matrixUnavailable'),
          orgDefined: '—',
          wsOverrides: '—',
          projOverrides: '—',
          syncLabel: '—',
          kindId: '',
          domain: '',
          orgHref: '',
          workspaceTargets: [],
          hasWorkspaceTargets: false,
          projectTargets: [],
          hasProjectTargets: false
        }
      ]
    }
  }
  return { rows: raw.map((k, i) => projectOrgMatrixRow(k, i, locale, place)) }
}

/**
 * Largest audit page the service returns (the paged-command limit): the overview's builds and
 * activity counts stop here and show as a lower bound. `fetchWeekBuilds` and `fetchWeekActivity`
 * ask for this page size.
 */
export const WEEK_BUILDS_PAGE = 200

/**
 * Overview builds stat: accepted builds among the week's build audit entries, `200+` on a full
 * page.
 */
export function weekBuildsStat(raw: unknown): string {
  const entries = Array.isArray(raw) ? (raw as readonly Record<string, unknown>[]) : []
  if (entries.length >= WEEK_BUILDS_PAGE) return `${WEEK_BUILDS_PAGE}+`
  return String(entries.filter((rec) => rec.outcome === undefined || rec.outcome === 'ok').length)
}

/**
 * Overview activity stat: entries of the week's audit log that the activity feed would show
 * (accepted, not quiet), `200+` on a full page.
 */
export function weekActivityStat(raw: unknown): string {
  const entries = Array.isArray(raw) ? (raw as readonly Record<string, unknown>[]) : []
  if (entries.length >= WEEK_BUILDS_PAGE) return `${WEEK_BUILDS_PAGE}+`
  return String(entries.filter(isActivityEntry).length)
}

export default defineHelper({})
