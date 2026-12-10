/** Reactive derivation for Project Home chrome, delivery pipeline, and local dev session status. */
import { defineDerive, normalizeUiLocale } from '@migaia/part-host'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import type { ITianshuPipelineStep } from '@migaia/part-plugin-shadcn'
import { formatMessage } from '@migaia/part-runtime'
import { filterUnusedParts } from '../helpers/map-filter.ts'
import { parseProjectGraph } from '../helpers/map-graph.ts'
import { buildProjectTabs } from '../helpers/project-chrome.ts'
import { shortBuildToken } from '../helpers/format.ts'
import { tConsole } from '../messages/console.ts'

/** Terminal failure or in-progress build statuses excluded from live environment badges. */
const NON_OK_BUILD_STATUSES: ReadonlySet<string> = new Set([
  'failed',
  'queued',
  'running',
  'cancelled'
])

/** Whether the `env` pointer names `build` (`envs` is set by the build list). */
function servesEnv(build: Record<string, unknown>, env: string): boolean {
  return Array.isArray(build.envs) && build.envs.includes(env)
}

/** Returns true when a build record represents a completed, healthy build. */
function isHealthyBuild(build: Record<string, unknown>): boolean {
  return !NON_OK_BUILD_STATUSES.has(String(build.status ?? ''))
}

/** Formats a build record id into a short `#xxxxxxxx` display token. */
function formatShortBuildId(build: Record<string, unknown> | undefined): string {
  return typeof build?.id === 'string' && build.id.length > 10
    ? shortBuildToken(build.id)
    : String(build?.id ?? '')
}

/** Computes Project Home chrome, delivery pipeline, and Local · running/offline status. */
export function computeProjectView(stores: {
  readonly session: Record<string, unknown>
  readonly catalog: Record<string, unknown>
}) {
  const { session: s, catalog: c } = stores
  const locale = normalizeUiLocale(s.locale, CONSOLE_DEFAULT_LOCALE)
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
  const parsedMap = parseProjectGraph(c.projectMap, locale)
  const { graph: projectOnlyGraph } = filterUnusedParts(parsedMap, false)
  const graphCountLabel = formatMessage(tConsole(locale, 'map.graphCounts'), {
    nodes: projectOnlyGraph.nodes.length,
    edges: projectOnlyGraph.edges.length
  })
  const rawBuilds = Array.isArray(c.builds) ? (c.builds as readonly Record<string, unknown>[]) : []
  const latest = rawBuilds[0]
  const buildStatus = typeof latest?.status === 'string' ? latest.status : 'idle'
  /** Builds the staging and production pointers name (`envs` from the build list). */
  const stagingBuild = rawBuilds.find((b) => isHealthyBuild(b) && servesEnv(b, 'staging'))
  const prodBuild = rawBuilds.find((b) => isHealthyBuild(b) && servesEnv(b, 'prod'))
  const shortLatest = latest ? formatShortBuildId(latest) : buildStatus
  const none = tConsole(locale, 'builds.none')
  const deliverySteps: readonly ITianshuPipelineStep[] = [
    {
      id: 'draft',
      title: tConsole(locale, 'delivery.stageDraft'),
      subtitle: graphCountLabel,
      live: true
    },
    {
      id: 'build',
      title: tConsole(locale, 'delivery.stageBuild'),
      subtitle: rawBuilds.length > 0 ? shortLatest : none,
      live: rawBuilds.length > 0 && buildStatus !== 'failed'
    },
    {
      id: 'staging',
      title: tConsole(locale, 'delivery.stageStaging'),
      subtitle: stagingBuild ? formatShortBuildId(stagingBuild) : none,
      live: stagingBuild !== undefined
    },
    {
      id: 'prod',
      title: tConsole(locale, 'delivery.stageProd'),
      subtitle: prodBuild ? formatShortBuildId(prodBuild) : none,
      live: prodBuild !== undefined
    }
  ]
  const devSessions = c.devSessions as
    | { readonly mine?: { readonly origin?: string; readonly reachable?: boolean } }
    | null
    | undefined
  const hasLocalDevSession = Boolean(devSessions?.mine?.origin)
  const isLocalReachable = hasLocalDevSession && devSessions?.mine?.reachable !== false
  // An environment serves nothing until a build is published there (its address answers an
  // error), so the running-app link opens staging when it serves a build, else dev.
  const appEnv =
    stagingBuild !== undefined
      ? 'staging'
      : rawBuilds.some((b) => isHealthyBuild(b) && servesEnv(b, 'dev'))
        ? 'dev'
        : ''
  const devAppHref =
    appEnv !== '' && tenant !== '' && workspace !== '' && project !== ''
      ? `/api/t/${encodeURIComponent(tenant)}/w/${encodeURIComponent(workspace)}/p/${encodeURIComponent(project)}/envs/${appEnv}/`
      : ''
  return {
    projectTitle,
    isReadOnlyDemo,
    canWrite: !isReadOnlyDemo,
    linkLocalDisabledTitle: isReadOnlyDemo ? tConsole(locale, 'project.linkLocalDemoDisabled') : '',
    copyActionVariant: isReadOnlyDemo ? 'primary' : 'default',
    tabs,
    activeTabId: tabs.find((t) => t.active)?.id ?? 'map',
    devAppHref,
    hasDevApp: devAppHref !== '',
    devAppLabel: tConsole(locale, appEnv === 'dev' ? 'builds.envDev' : 'delivery.stageStaging'),
    hasLocalDevSession,
    isLocalReachable,
    localRunningLabel: isLocalReachable
      ? tConsole(locale, 'project.localRunning')
      : tConsole(locale, 'project.localOffline'),
    localStatusTone: isLocalReachable ? 'success' : 'warning',
    graphCountLabel,
    deliverySteps
  }
}

export default defineDerive({ reads: ['session', 'catalog'], compute: 'computeProjectView' })
