/** Pure helper building Org Overview Material Inheritance Matrix rows from `orgSummary.matrix`. */
import { defineHelper } from '@migaia/part-host'
import { govKindLabel } from './gov-labels.ts'
import { tConsole } from '../messages/console.ts'

/** Projects one raw org-summary kind record into a display row. */
function projectOrgMatrixRow(k: Record<string, unknown>, i: number, locale: string) {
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
    orgDefined: String(k.orgDefined ?? 0),
    wsOverrides: String(k.workspaceOverrides ?? 0),
    projOverrides: String(k.projectOverrides ?? 0),
    syncLabel
  }
}

/** Builds Material Inheritance Matrix rows strictly from `catalog.orgSummary.matrix`. */
export function buildOrgMatrix(orgSummary: unknown, locale: string) {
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
          syncLabel: '—'
        }
      ]
    }
  }
  return { rows: raw.map((k, i) => projectOrgMatrixRow(k, i, locale)) }
}

export default defineHelper({})
