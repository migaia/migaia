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
    { id: 'orgDefined', header: tConsole(locale, 'org.matrixColOrg'), field: 'orgDefined', align: 'right' },
    { id: 'wsOverrides', header: tConsole(locale, 'org.matrixColWs'), field: 'wsOverrides', align: 'right' },
    { id: 'projOverrides', header: tConsole(locale, 'org.matrixColProj'), field: 'projOverrides', align: 'right' },
    { id: 'syncLabel', header: tConsole(locale, 'org.matrixColSync'), field: 'syncLabel', align: 'right' }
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
    ['preset', 'gov.kind.preset', presetsCount, 0, false],
    ['theme', 'gov.kind.theme', 0, 0, true],
    ['asset', 'gov.kind.asset', 0, 0, true],
    ['model', 'gov.kind.model', 0, 0, true],
    ['store', 'gov.kind.store', 0, 0, true],
    ['derive', 'gov.kind.derive', 0, 0, true],
    ['context', 'gov.kind.context', 0, 0, true],
    ['resource', 'gov.kind.resource', 0, 0, true],
    ['effect', 'gov.kind.effect', 0, 0, true],
    ['hook', 'gov.kind.hook', 0, 0, true],
    ['helper', 'gov.kind.helper', 0, 0, true],
    ['part', 'gov.kind.part', 0, materialsCount, true],
    ['layout', 'gov.kind.layout', 0, 0, true],
    ['fragment', 'gov.kind.fragment', 0, 0, true],
    ['page', 'gov.kind.page', 0, 0, true],
    ['errors', 'gov.kind.errors', 0, 0, true],
    ['messages', 'gov.kind.messages', 0, 0, true],
    ['plugin', 'gov.kind.plugin', 0, 0, true],
    ['policy', 'gov.kind.policy', 0, 0, false]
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
