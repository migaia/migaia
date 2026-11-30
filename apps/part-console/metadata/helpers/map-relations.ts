/** Pure relation-grouping & clean contract formatter for the Obsidian-style Project Map inspector. */
import { defineHelper } from '@migaia/part-host'
import type { IGraph3dData, IGraph3dNode } from '@migaia/part-plugin-graphics'
import type { ITianshuContractRow, ITianshuGraphRelationItem } from '@migaia/part-plugin-shadcn'

const EDGE_KIND_ZH: Readonly<Record<string, string>> = {
  reads: '读取',
  writes: '写入',
  'instance-of': '使用',
  uses: '使用',
  renders: '渲染',
  calls: '调用',
  navigates: '跳转',
  binds: '绑定'
}

/** Strips any host absolute path prefix as defense-in-depth before rendering file paths. */
export function sanitizeLocationPath(raw: string | undefined): string | undefined {
  if (!raw) return undefined
  const trimmed = raw.trim()
  if (trimmed === '') return undefined
  const pkgMatch = /\/(?:packages|apps)\/([^/]+)\/(.+)$/.exec(trimmed)
  if (pkgMatch) return `${pkgMatch[1]}/${pkgMatch[2]}`
  if (trimmed.startsWith('/') || /^[A-Za-z]:[\\/]/.test(trimmed)) {
    const parts = trimmed.split(/[\\/]/).filter(Boolean)
    return parts.slice(-3).join('/')
  }
  return trimmed
}

/** Formats a contract value cleanly without dumping raw JSON blobs. */
function formatContractScalar(v: unknown): string {
  if (Array.isArray(v)) return v.map((x) => String(x)).join(', ')
  if (typeof v === 'object' && v !== null) {
    return Object.entries(v as Record<string, unknown>)
      .filter(([, iv]) => iv !== undefined && iv !== null && typeof iv !== 'object')
      .map(([ik, iv]) => `${ik}: ${String(iv)}`)
      .join(' · ')
  }
  return String(v)
}

const INTERNAL_CONTRACT_KEYS = new Set(['kind', 'id', 'origin', 'source', 'config'])

/** Strips technical `ns:` prefix for human display in inspector titles and relations. */
export function humanDisplayName(raw: string): string {
  const idx = raw.indexOf(':')
  return idx > 0 && idx < raw.length - 1 ? raw.slice(idx + 1) : raw
}

/** Projects clean contract KV rows and localized incoming/outgoing/usedBy relations for `selectedId`. */
export function buildMapRelations(
  graph: IGraph3dData,
  nodeById: ReadonlyMap<string, IGraph3dNode>,
  selectedId: string,
  rawContract: Record<string, unknown> | undefined,
  locale = 'zh'
) {
  const contractRows: ITianshuContractRow[] = []
  if (rawContract != null) {
    for (const [k, v] of Object.entries(rawContract)) {
      if (v === undefined || v === null || INTERNAL_CONTRACT_KEYS.has(k)) continue
      const rawVal = k === 'path' || k === 'file' ? (sanitizeLocationPath(String(v)) ?? '') : formatContractScalar(v)
      if (rawVal !== '') contractRows.push({ id: k, label: k, value: rawVal })
    }
  }
  const edgeLabel = (ek: string) => (locale === 'en' ? ek : (EDGE_KIND_ZH[ek] ?? ek))
  const incoming: ITianshuGraphRelationItem[] = []
  const outgoing: ITianshuGraphRelationItem[] = []
  const usedBy: ITianshuGraphRelationItem[] = []
  for (const e of graph.edges) {
    if (e.to === selectedId) {
      const s = nodeById.get(e.from)
      const item = { id: e.from, label: humanDisplayName(s?.label ?? e.from), edgeKind: edgeLabel(e.kind), nodeKind: s?.kind }
      incoming.push(item)
      if (e.kind === 'uses' || e.kind === 'renders' || e.kind === 'reads' || e.kind === 'instance-of') usedBy.push(item)
    }
    if (e.from === selectedId) {
      const d = nodeById.get(e.to)
      outgoing.push({ id: e.to, label: humanDisplayName(d?.label ?? e.to), edgeKind: edgeLabel(e.kind), nodeKind: d?.kind })
    }
  }
  return { contractRows, incoming, outgoing, usedBy }
}

export default defineHelper({})
