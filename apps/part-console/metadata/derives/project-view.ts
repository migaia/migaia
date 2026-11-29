/** Reactive derivation for Project Home: tabs, 3D metadata graph, Obsidian inspector, and delivery pipeline. */
import { defineDerive } from '@migaia/part-host'
import type { IGraph3dData, IGraph3dEdge, IGraph3dNode } from '@migaia/part-plugin-graphics'
import type {
  ITianshuContractRow,
  ITianshuGraphKindChip,
  ITianshuGraphRelationItem,
  ITianshuPipelineStep,
  ITianshuSegmentOption
} from '@migaia/part-plugin-shadcn'

/** One project sub-navigation tab item. */
type IProjectTabItem = {
  readonly id: string
  readonly label: string
  readonly href?: string
  readonly active?: boolean
  readonly onClick?: () => void
}
import { formatMessage } from '@migaia/part-runtime'
import { navigateTo } from '../helpers/nav.ts'
import { tConsole } from '../messages/console.ts'

/** Normalizes raw graph payload from `catalog.projectMap` into typed `IGraph3dData`. */
function parseGraph(raw: unknown): IGraph3dData {
  const obj = raw as { readonly nodes?: readonly unknown[]; readonly edges?: readonly unknown[] } | null | undefined
  const rawNodes = Array.isArray(obj?.nodes) ? obj.nodes : []
  const rawEdges = Array.isArray(obj?.edges) ? obj.edges : []
  let maxAbs = 0
  for (const item of rawNodes) {
    const rec = item as Record<string, unknown>
    if (typeof rec.x === 'number') maxAbs = Math.max(maxAbs, Math.abs(rec.x))
    if (typeof rec.y === 'number') maxAbs = Math.max(maxAbs, Math.abs(rec.y))
    if (typeof rec.z === 'number') maxAbs = Math.max(maxAbs, Math.abs(rec.z))
  }
  const useServerCoords = maxAbs > 15
  const nodes: IGraph3dNode[] = []
  for (const item of rawNodes) {
    const rec = item as Record<string, unknown>
    const id = typeof rec.id === 'string' ? rec.id : ''
    if (id === '') continue
    nodes.push({
      id,
      kind: typeof rec.kind === 'string' ? rec.kind : 'part',
      label: typeof rec.label === 'string' && rec.label !== '' ? rec.label : id,
      ...(typeof rec.address === 'string' ? { address: rec.address } : {}),
      ...(useServerCoords && typeof rec.x === 'number' ? { x: rec.x } : {}),
      ...(useServerCoords && typeof rec.y === 'number' ? { y: rec.y } : {}),
      ...(useServerCoords && typeof rec.z === 'number' ? { z: rec.z } : {})
    })
  }
  const edges: IGraph3dEdge[] = []
  for (const item of rawEdges) {
    const rec = item as Record<string, unknown>
    const from = typeof rec.from === 'string' ? rec.from : ''
    const to = typeof rec.to === 'string' ? rec.to : ''
    if (from === '' || to === '') continue
    edges.push({ from, to, kind: typeof rec.kind === 'string' ? rec.kind : 'uses' })
  }
  return { nodes, edges }
}

/** Builds project sub-navigation tabs with declarative `onClick` SPA routing. */
function buildProjectTabs(
  tenant: string,
  workspace: string,
  project: string,
  currentPath: string,
  locale: string
): readonly IProjectTabItem[] {
  if (tenant === '' || workspace === '' || project === '') return []
  const base = `/t/${encodeURIComponent(tenant)}/w/${encodeURIComponent(workspace)}/p/${encodeURIComponent(project)}`
  const defs = [
    { id: 'map', label: tConsole(locale, 'nav.projectMap'), href: base, active: currentPath === base },
    { id: 'history', label: tConsole(locale, 'nav.history'), href: `${base}/history`, active: currentPath === `${base}/history` },
    { id: 'builds', label: tConsole(locale, 'nav.builds'), href: `${base}/builds`, active: currentPath === `${base}/builds` },
    { id: 'data', label: tConsole(locale, 'nav.data'), href: `${base}/data`, active: currentPath === `${base}/data` },
    { id: 'assets', label: tConsole(locale, 'nav.assets'), href: `${base}/assets`, active: currentPath === `${base}/assets` },
    { id: 'materials', label: tConsole(locale, 'nav.materials'), href: `${base}/materials`, active: currentPath === `${base}/materials` }
  ]
  return defs.map((d) => ({ ...d, onClick: () => navigateTo(d.href) }))
}

/** Projects the Obsidian-style inspector model for the selected 3D graph node. */
function buildInspector(
  graph: IGraph3dData,
  selectedId: string,
  detailRaw: unknown,
  localDepth: number,
  locale: string
) {
  const nodeById = new Map<string, IGraph3dNode>()
  for (const n of graph.nodes) nodeById.set(n.id, n)
  const node = nodeById.get(selectedId)
  const detail = detailRaw as Record<string, unknown> | null | undefined
  const detailNode = (detail?.node ?? detail) as Record<string, unknown> | null | undefined
  const matchesDetail =
    detailNode !== null &&
    detailNode !== undefined &&
    (String(detailNode.id ?? '') === selectedId || String(detailNode.address ?? '') === selectedId)
  const title = (matchesDetail && typeof detailNode.label === 'string' ? detailNode.label : node?.label) ?? selectedId
  const kind = (matchesDetail && typeof detailNode.kind === 'string' ? detailNode.kind : node?.kind) ?? 'part'
  const address = (matchesDetail && typeof detailNode.address === 'string' ? detailNode.address : node?.address) ?? selectedId
  const loc = matchesDetail ? (detailNode.loc as { readonly file?: string; readonly line?: number } | undefined) : undefined
  const file = typeof loc?.file === 'string' ? loc.file : matchesDetail && typeof detailNode.file === 'string' ? detailNode.file : undefined
  const line = typeof loc?.line === 'number' ? loc.line : matchesDetail && typeof detailNode.line === 'number' ? detailNode.line : undefined
  const location = file !== undefined ? (line !== undefined ? `${file}:${line}` : file) : undefined
  const description = matchesDetail && typeof detailNode.description === 'string' ? detailNode.description : undefined

  const contractRows: ITianshuContractRow[] = []
  const rawContract = matchesDetail ? (detail?.contract as Record<string, unknown> | undefined) : undefined
  if (rawContract !== undefined && rawContract !== null) {
    for (const [k, v] of Object.entries(rawContract)) {
      if (v === undefined || v === null) continue
      const formatted = Array.isArray(v) ? v.join(', ') : typeof v === 'object' ? JSON.stringify(v) : String(v)
      if (formatted !== '') contractRows.push({ id: k, label: k, value: formatted })
    }
  }

  const incoming: ITianshuGraphRelationItem[] = []
  const outgoing: ITianshuGraphRelationItem[] = []
  for (const edge of graph.edges) {
    if (edge.to === selectedId) {
      const src = nodeById.get(edge.from)
      incoming.push({ id: edge.from, label: src?.label ?? edge.from, edgeKind: edge.kind, nodeKind: src?.kind })
    }
    if (edge.from === selectedId) {
      const dst = nodeById.get(edge.to)
      outgoing.push({ id: edge.to, label: dst?.label ?? edge.to, edgeKind: edge.kind, nodeKind: dst?.kind })
    }
  }
  const usedBy = incoming.filter((r) => r.edgeKind === 'uses' || r.edgeKind === 'renders' || r.edgeKind === 'reads')
  const depthOptions: readonly ITianshuSegmentOption[] = [
    { id: '0', label: tConsole(locale, 'map.depthAll') },
    { id: '1', label: '1' },
    { id: '2', label: '2' },
    { id: '3', label: '3' }
  ]

  return {
    kindLabel: kind,
    title,
    address,
    location,
    description,
    contractRows,
    incoming,
    outgoing,
    usedBy,
    depth: String(localDepth),
    depthOptions
  }
}

/** Computes Project Home view model, 3D graph controls, inspector, and delivery pipeline. */
export function computeProjectView(stores: {
  readonly session: Record<string, unknown>
  readonly ui: Record<string, unknown>
  readonly catalog: Record<string, unknown>
}) {
  const s = stores.session
  const u = stores.ui
  const c = stores.catalog
  const locale = s.locale === 'en' ? 'en' : 'zh'
  const tenant = String(s.activeTenant ?? '')
  const workspace = String(s.activeWorkspace ?? '')
  const project = String(s.activeProject ?? '')
  const currentPath = String(c.currentPath ?? '/')

  const rootMe = c.me as { readonly output?: Record<string, unknown> } & Record<string, unknown> | undefined
  const tenants = (rootMe?.output?.tenants ?? rootMe?.tenants ?? []) as readonly Record<string, unknown>[]
  const matched = tenants.find((t) => t.id === tenant)
  const isReadOnlyDemo = matched?.name === 'Demo' || tenant === 'demo' || matched?.role === 'viewer'
  const canWrite = !isReadOnlyDemo

  const rawProj = Array.isArray(c.projects) ? (c.projects as readonly Record<string, unknown>[]) : []
  const projRec = rawProj.find((p) => p.id === project)
  const projectTitle = typeof projRec?.title === 'string' && projRec.title.trim() !== '' ? projRec.title.trim() : project
  const tabs = buildProjectTabs(tenant, workspace, project, currentPath, locale)

  const graph = parseGraph(c.projectMap)
  const kindCounts = new Map<string, number>()
  for (const n of graph.nodes) kindCounts.set(n.kind, (kindCounts.get(n.kind) ?? 0) + 1)
  const activeKind = String(u.mapKindFilter ?? 'all')
  const kindChips: ITianshuGraphKindChip[] = [
    { id: 'all', label: tConsole(locale, 'common.all'), count: graph.nodes.length, active: activeKind === 'all' }
  ]
  for (const [k, count] of kindCounts.entries()) {
    kindChips.push({ id: k, label: k, count, active: activeKind === k })
  }
  const kindFilters = activeKind === 'all' ? undefined : [activeKind]
  const selectedNodeId = String(u.selectedNodeId ?? '')
  const hasSelection = selectedNodeId !== '' && graph.nodes.some((n) => n.id === selectedNodeId)
  const localGraphDepth = Number(u.localGraphDepth ?? 0)
  const inspector = hasSelection
    ? buildInspector(graph, selectedNodeId, c.nodeDetail, localGraphDepth, locale)
    : buildInspector(graph, '', null, 0, locale)

  const rawBuilds = Array.isArray(c.builds) ? (c.builds as readonly Record<string, unknown>[]) : []
  const latestBuild = rawBuilds[0]
  const buildStatus = typeof latestBuild?.status === 'string' ? latestBuild.status : 'idle'
  const deliverySteps: readonly ITianshuPipelineStep[] = [
    {
      id: 'draft',
      title: tConsole(locale, 'delivery.stageDraft'),
      subtitle: formatMessage(tConsole(locale, 'map.graphCounts'), { nodes: graph.nodes.length, edges: graph.edges.length }),
      live: true
    },
    {
      id: 'build',
      title: tConsole(locale, 'delivery.stageBuild'),
      subtitle: rawBuilds.length > 0 ? String(latestBuild?.id ?? buildStatus) : tConsole(locale, 'builds.none'),
      live: rawBuilds.length > 0
    },
    {
      id: 'staging',
      title: tConsole(locale, 'delivery.stageStaging'),
      subtitle: rawBuilds.some((b) => b.env === 'staging') ? 'staging' : tConsole(locale, 'builds.none'),
      live: rawBuilds.some((b) => b.env === 'staging')
    },
    {
      id: 'prod',
      title: tConsole(locale, 'delivery.stageProd'),
      subtitle: rawBuilds.some((b) => b.env === 'prod') ? 'prod' : tConsole(locale, 'builds.none'),
      live: rawBuilds.some((b) => b.env === 'prod')
    }
  ]

  const activeTabId = tabs.find((t) => t.active)?.id ?? 'map'
  const devAppHref =
    tenant !== '' && workspace !== '' && project !== ''
      ? `/api/t/${encodeURIComponent(tenant)}/w/${encodeURIComponent(workspace)}/p/${encodeURIComponent(project)}/env/dev/artifact`
      : ''

  const linkDir = String(u.linkLocalDir || '.')
  const linkMeta = String(u.linkLocalMetaDir || './metadata')
  const linkFmt =
    u.linkLocalFormat === 'json' || u.linkLocalFormat === 'yaml' ? u.linkLocalFormat : 'ts'
  const mintedLinkCommand = String(u.linkCommandText ?? '').trim()
  const linkCommandText =
    mintedLinkCommand !== ''
      ? mintedLinkCommand
      : `partom link --org ${tenant || '<org>'} --workspace ${workspace || '<workspace>'} --project ${project || '<project>'} --dir ${linkDir} --metadata ${linkMeta} --format ${linkFmt}`
  const linkConfigPreview = JSON.stringify(
    {
      version: 1,
      org: { id: tenant || '<org>', catalogUrl: 'http://127.0.0.1:5173' },
      workspace: { id: workspace || '<workspace>' },
      user: { id: String(s.userId || 'local'), email: String(s.email || '') },
      link: {
        daemonPort: 5179,
        projects: {
          [project || '<project>']: {
            projectId: project || '<project>',
            dir: linkDir,
            metadataDir: linkMeta
          }
        }
      }
    },
    null,
    2
  )

  return {
    projectTitle,
    isReadOnlyDemo,
    canWrite,
    copyActionVariant: isReadOnlyDemo ? 'primary' : 'default',
    tabs,
    activeTabId,
    devAppHref,
    hasDevApp: devAppHref !== '',
    linkCommandText,
    linkConfigPreview,
    linkFormatOptions: [
      { id: 'ts', label: 'config.ts' },
      { id: 'json', label: 'config.json' },
      { id: 'yaml', label: 'config.yaml' }
    ],
    graph,
    nodeCount: graph.nodes.length,
    hasGraph: graph.nodes.length > 0,
    isEmptyGraph: graph.nodes.length === 0,
    graphCountLabel: formatMessage(tConsole(locale, 'map.graphCounts'), {
      nodes: graph.nodes.length,
      edges: graph.edges.length
    }),
    kindChips,
    kindFilters,
    selectedNodeId: hasSelection ? selectedNodeId : undefined,
    hasSelection,
    localGraphDepth: localGraphDepth > 0 ? localGraphDepth : undefined,
    inspector,
    deliverySteps,
    editorHref: `/editor?tenant=${encodeURIComponent(tenant)}&workspace=${encodeURIComponent(workspace)}&project=${encodeURIComponent(project)}${hasSelection ? `&node=${encodeURIComponent(selectedNodeId)}` : ''}`
  }
}

export default defineDerive({
  reads: ['session', 'ui', 'catalog'],
  compute: 'computeProjectView'
})
