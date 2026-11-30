/**
 * Reactive derivation for Project Home chrome: delivery pipeline, local dev session, and 3-way sync
 * conflicts.
 */
import { defineDerive } from '@migaia/part-host'
import type { ITianshuPipelineStep } from '@migaia/part-plugin-shadcn'
import { formatMessage } from '@migaia/part-runtime'
import { filterUnusedParts, parseProjectGraph } from '../helpers/map-graph.ts'
import { buildLinkPreview, buildProjectTabs } from '../helpers/project-chrome.ts'
import { tConsole } from '../messages/console.ts'

/**
 * Computes Project Home chrome, delivery pipeline, Local · running/offline status, and sync
 * conflict rows.
 */
export function computeProjectView(stores: {
  readonly session: Record<string, unknown>
  readonly ui: Record<string, unknown>
  readonly catalog: Record<string, unknown>
}) {
  const { session: s, ui: u, catalog: c } = stores
  const locale = s.locale === 'en' ? 'en' : 'zh'
  const tenant = String(s.activeTenant ?? '')
  const workspace = String(s.activeWorkspace ?? '')
  const project = String(s.activeProject ?? '')
  const currentPath = String(c.currentPath ?? '/')

  const rootMe = c.me as
    | ({ readonly output?: Record<string, unknown> } & Record<string, unknown>)
    | undefined
  const tenants = (rootMe?.output?.tenants ?? rootMe?.tenants ?? []) as readonly Record<
    string,
    unknown
  >[]
  const matched = tenants.find((t) => t.id === tenant)
  const isReadOnlyDemo = matched?.name === 'Demo' || tenant === 'demo' || matched?.role === 'viewer'

  const rawProj = Array.isArray(c.projects)
    ? (c.projects as readonly Record<string, unknown>[])
    : []
  const projRec = rawProj.find((p) => p.id === project)
  const projectTitle =
    typeof projRec?.title === 'string' && projRec.title.trim() !== ''
      ? projRec.title.trim()
      : project
  const tabs = buildProjectTabs(tenant, workspace, project, currentPath, locale)

  const parsedMap = parseProjectGraph(c.projectMap)
  const { graph: projectOnlyGraph } = filterUnusedParts(parsedMap, false)
  const graphCountLabel = formatMessage(tConsole(locale, 'map.graphCounts'), {
    nodes: projectOnlyGraph.nodes.length,
    edges: projectOnlyGraph.edges.length
  })

  const rawBuilds = Array.isArray(c.builds) ? (c.builds as readonly Record<string, unknown>[]) : []
  const latest = rawBuilds[0]
  const buildStatus = typeof latest?.status === 'string' ? latest.status : 'idle'
  const isOk = (b: Record<string, unknown>) =>
    !['failed', 'queued', 'running', 'cancelled'].includes(String(b.status ?? ''))
  const stagingBuild = rawBuilds.find((b) => isOk(b) && (b.env === 'staging' || b.env === 'dev' || b.env === undefined))
  const prodBuild = rawBuilds.find((b) => isOk(b) && b.env === 'prod')
  const fmtBuild = (b: Record<string, unknown> | undefined) =>
    typeof b?.id === 'string' && b.id.length > 10 ? `#${b.id.slice(0, 8)}` : String(b?.id ?? '')
  const shortLatest = latest ? fmtBuild(latest) : buildStatus
  const none = tConsole(locale, 'builds.none')
  const deliverySteps: readonly ITianshuPipelineStep[] = [
    { id: 'draft', title: tConsole(locale, 'delivery.stageDraft'), subtitle: graphCountLabel, live: true },
    { id: 'build', title: tConsole(locale, 'delivery.stageBuild'), subtitle: rawBuilds.length > 0 ? shortLatest : none, live: rawBuilds.length > 0 && buildStatus !== 'failed' },
    { id: 'staging', title: tConsole(locale, 'delivery.stageStaging'), subtitle: stagingBuild ? fmtBuild(stagingBuild) : none, live: stagingBuild !== undefined },
    { id: 'prod', title: tConsole(locale, 'delivery.stageProd'), subtitle: prodBuild ? fmtBuild(prodBuild) : none, live: prodBuild !== undefined }
  ]

  const devSessions = c.devSessions as
    | { readonly mine?: { readonly origin?: string; readonly reachable?: boolean } }
    | null
    | undefined
  const hasLocalDevSession = Boolean(devSessions?.mine?.origin)
  const isLocalReachable = hasLocalDevSession && devSessions?.mine?.reachable !== false
  const decisions = (u.syncDecisions as Record<string, string> | undefined) ?? {}
  const syncConflictRows = (
    Array.isArray(u.syncConflicts) ? (u.syncConflicts as readonly Record<string, unknown>[]) : []
  ).map((item, i) => {
    const path = typeof item.path === 'string' ? item.path : `conflict-${i}`
    const decision = decisions[path] === 'accept' ? 'accept' : 'skip'
    return {
      id: path,
      path,
      kind: typeof item.kind === 'string' ? item.kind : 'modified',
      decision,
      acceptVariant: decision === 'accept' ? 'primary' : 'ghost',
      skipVariant: decision === 'skip' ? 'primary' : 'ghost'
    }
  })
  const lockedList = Array.isArray(u.syncLockedVersions)
    ? (u.syncLockedVersions as readonly string[])
    : []
  const devAppHref =
    tenant !== '' && workspace !== '' && project !== ''
      ? `/api/t/${encodeURIComponent(tenant)}/w/${encodeURIComponent(workspace)}/p/${encodeURIComponent(project)}/env/dev/artifact`
      : ''
  const writableTenants = tenants
    .filter((t) => t.name !== 'Demo' && t.id !== 'demo' && t.role !== 'viewer')
    .map((t) => ({ id: String(t.id ?? ''), label: typeof t.name === 'string' && t.name.trim() !== '' ? t.name.trim() : String(t.id ?? '') }))
    .filter((t) => t.id !== '')
  const copyTenantOptions = writableTenants.length > 0 ? writableTenants : tenant !== '' ? [{ id: tenant, label: String(matched?.name ?? tenant) }] : []
  const targetWsRaw = Array.isArray(c.copyTargetWorkspaces) ? (c.copyTargetWorkspaces as readonly Record<string, unknown>[]) : []
  const fallbackWsRaw = !isReadOnlyDemo && Array.isArray(c.workspaces) ? (c.workspaces as readonly Record<string, unknown>[]) : []
  const copyWorkspaceOptions = (targetWsRaw.length > 0 ? targetWsRaw : fallbackWsRaw)
    .filter((w) => typeof w.id === 'string' && w.id !== '')
    .map((w) => ({ id: String(w.id), label: typeof w.title === 'string' && w.title.trim() !== '' ? w.title.trim() : String(w.id) }))
  const { linkCommandText, linkConfigPreview } = buildLinkPreview(tenant, workspace, project, s, u)

  return {
    projectTitle,
    isReadOnlyDemo,
    canWrite: !isReadOnlyDemo,
    copyTenantOptions,
    copyWorkspaceOptions,
    linkLocalDisabledTitle: isReadOnlyDemo
      ? tConsole(locale, 'project.linkLocalDemoDisabled')
      : '',
    copyActionVariant: isReadOnlyDemo ? 'primary' : 'default',
    tabs,
    activeTabId: tabs.find((t) => t.active)?.id ?? 'map',
    devAppHref,
    hasDevApp: devAppHref !== '',
    hasLocalDevSession,
    isLocalReachable,
    localRunningLabel: isLocalReachable
      ? tConsole(locale, 'project.localRunning')
      : tConsole(locale, 'project.localOffline'),
    localStatusTone: isLocalReachable ? 'success' : 'warning',
    syncConflictRows,
    hasLockedSyncVersions: lockedList.length > 0,
    syncLockedSummary:
      lockedList.length > 0
        ? `${tConsole(locale, 'sync.lockedLabel')}: ${lockedList.join(', ')}`
        : '',
    linkCommandText,
    linkConfigPreview,
    graphCountLabel,
    deliverySteps,
    linkFormatOptions: [
      { id: 'ts', label: 'config.ts' },
      { id: 'json', label: 'config.json' },
      { id: 'yaml', label: 'config.yaml' }
    ]
  }
}

export default defineDerive({ reads: ['session', 'ui', 'catalog'], compute: 'computeProjectView' })
