/** Pure helper building Org Overview Material Inheritance Matrix rows from `orgSummary.matrix`. */
import { defineHelper } from '@migaia/part-host'
import type { ITianshuTableColumn } from '@migaia/part-plugin-shadcn'
import { govKindLabel } from './gov-labels.ts'
import { tConsole, type IConsoleMessageKey } from '../messages/console.ts'

/** Table column shape for the Org Material Inheritance Matrix. */
type ICol = ITianshuTableColumn<Record<string, unknown>>

/** Static column schema for the Org Material Inheritance Matrix (5 fixed columns). */
const MATRIX_COL_SPECS: readonly (readonly [string, IConsoleMessageKey, boolean])[] = [
  ['kind', 'org.matrixColKind', true],
  ['orgDefined', 'org.matrixColOrg', false],
  ['wsOverrides', 'org.matrixColWs', false],
  ['projOverrides', 'org.matrixColProj', false],
  ['syncLabel', 'org.matrixColSync', false]
]

/** Builds localized column definitions for the Org Material Inheritance Matrix. */
function buildOrgMatrixColumns(locale: string): readonly ICol[] {
  return MATRIX_COL_SPECS.map(([id, key, bold]) => ({
    id,
    header: tConsole(locale, key),
    field: id,
    ...(bold ? { bold: true } : { align: 'right' as const })
  }))
}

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
  const columns = buildOrgMatrixColumns(locale)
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
      columns,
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
  return { columns, rows: raw.map((k, i) => projectOrgMatrixRow(k, i, locale)) }
}

export default defineHelper({})
