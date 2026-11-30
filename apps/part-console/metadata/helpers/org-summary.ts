/** Pure helper building Org Overview Material Inheritance Matrix rows. */
import { defineHelper } from '@migaia/part-host'
import type { ITianshuTableColumn } from '@migaia/part-plugin-shadcn'
import { tConsole } from '../messages/console.ts'

type ICol = ITianshuTableColumn<Record<string, unknown>>
type IKey = Parameters<typeof tConsole>[1]

/** Builds Material Inheritance Matrix rows from `catalog.orgSummary` with graceful local fallback. */
export function buildOrgMatrix(
  orgSummary: unknown,
  presetsCount: number,
  materialsCount: number,
  gov: readonly Record<string, unknown>[],
  projectsCount: number,
  locale: string
) {
  const columns: readonly ICol[] = [
    { id: 'kind', header: tConsole(locale, 'org.matrixColKind'), field: 'kind', bold: true },
    {
      id: 'orgDefined',
      header: tConsole(locale, 'org.matrixColOrg'),
      field: 'orgDefined',
      align: 'right'
    },
    {
      id: 'wsOverrides',
      header: tConsole(locale, 'org.matrixColWs'),
      field: 'wsOverrides',
      align: 'right'
    },
    {
      id: 'projOverrides',
      header: tConsole(locale, 'org.matrixColProj'),
      field: 'projOverrides',
      align: 'right'
    },
    {
      id: 'syncLabel',
      header: tConsole(locale, 'org.matrixColSync'),
      field: 'syncLabel',
      align: 'right'
    }
  ]
  const raw = (orgSummary as { readonly kinds?: readonly Record<string, unknown>[] } | null)?.kinds
  if (Array.isArray(raw) && raw.length > 0) {
    return {
      columns,
      rows: raw.map((k, i) => ({
        id: String(k.kind ?? `kind-${i}`),
        kind: String(k.label ?? k.kind ?? ''),
        orgDefined: String(k.orgDefined ?? 0),
        wsOverrides: String(k.workspaceOverrides ?? 0),
        projOverrides: String(k.projectOverrides ?? 0),
        syncLabel: String(
          k.syncLabel ?? `${k.inSyncCount ?? 0}/${k.totalProjects ?? projectsCount}`
        )
      }))
    }
  }
  const sync = projectsCount > 0 ? `${projectsCount}/${projectsCount}` : '—'
  const specs: readonly (readonly [string, IKey, number, number, boolean])[] = [
    ['theme', 'gov.kind.theme', 0, 0, true],
    ['preset', 'gov.kind.preset', presetsCount, 0, false],
    ['part', 'gov.kind.part', 0, materialsCount, true],
    ['errors', 'gov.kind.errors', 0, 0, true],
    ['messages', 'gov.kind.messages', 0, 0, true]
  ]
  return {
    columns,
    rows: specs.map(([id, key, o, w, p]) => ({
      id,
      kind: tConsole(locale, key),
      orgDefined: String(o + gov.filter((g) => g.kind === id && g.scope === 'org').length),
      wsOverrides: String(w + gov.filter((g) => g.kind === id && g.scope === 'workspace').length),
      projOverrides: p
        ? String(gov.filter((g) => g.kind === id && g.scope === 'project').length)
        : '—',
      syncLabel: sync
    }))
  }
}

export default defineHelper({})
