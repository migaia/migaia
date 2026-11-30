/** Pure helper building Org Overview Material Inheritance Matrix rows from real `orgSummary.matrix`. */
import { defineHelper } from '@migaia/part-host'
import type { ITianshuTableColumn } from '@migaia/part-plugin-shadcn'
import { govKindLabel } from './gov-labels.ts'
import { tConsole } from '../messages/console.ts'

type ICol = ITianshuTableColumn<Record<string, unknown>>

/** Builds Material Inheritance Matrix rows strictly from `catalog.orgSummary.matrix` (no fake fallback). */
export function buildOrgMatrix(
  orgSummary: unknown,
  _presetsCount: number,
  _materialsCount: number,
  _gov: readonly Record<string, unknown>[],
  _projectsCount: number,
  locale: string
) {
  const columns: readonly ICol[] = [
    { id: 'kind', header: tConsole(locale, 'org.matrixColKind'), field: 'kind', bold: true },
    { id: 'orgDefined', header: tConsole(locale, 'org.matrixColOrg'), field: 'orgDefined', align: 'right' },
    { id: 'wsOverrides', header: tConsole(locale, 'org.matrixColWs'), field: 'wsOverrides', align: 'right' },
    { id: 'projOverrides', header: tConsole(locale, 'org.matrixColProj'), field: 'projOverrides', align: 'right' },
    { id: 'syncLabel', header: tConsole(locale, 'org.matrixColSync'), field: 'syncLabel', align: 'right' }
  ]
  const rec = orgSummary as { readonly matrix?: readonly Record<string, unknown>[]; readonly kinds?: readonly Record<string, unknown>[] } | null | undefined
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
  return {
    columns,
    rows: raw.map((k, i) => {
      const kindId = String(k.kind ?? `kind-${i}`)
      const using = Number(k.usingProjects ?? k.totalProjects ?? 0)
      const synced = Number(k.syncedProjects ?? k.inSyncCount ?? 0)
      const syncLabel = typeof k.syncLabel === 'string' && k.syncLabel !== '' ? k.syncLabel : using > 0 ? `${synced}/${using}` : '—'
      return {
        id: kindId,
        kind: govKindLabel(locale, kindId),
        orgDefined: String(k.orgDefined ?? 0),
        wsOverrides: String(k.workspaceOverrides ?? 0),
        projOverrides: String(k.projectOverrides ?? 0),
        syncLabel
      }
    })
  }
}

export default defineHelper({})
