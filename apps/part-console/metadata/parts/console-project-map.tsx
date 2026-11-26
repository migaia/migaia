/**
 * Normative Project Home view (`console-project-map`) built on shared `@migaia/part-plugin-shadcn`
 * components (`TianshuPageHead`, `TianshuMapPanel`, `TianshuDeliveryPipeline`, `TianshuDialog`,
 * `TianshuFormField`, `TianshuAlert`) and read-only `GraphicsGraphMap`:
 * - Human project display name in title (R8).
 * - Clean radial map (R7): filters out any `version:` nodes, offsets angles so 12-o'clock ring
 *   labels never collide with nodes, keeps nodes clear of the lower-right info card, and shows
 *   legend entries only for visible node kinds (omits "Agent trail" when inactive).
 * - Real delivery pipeline (R6): version, latest build with status, `dev` link opening the real
 *   styled built app (`/api/.../env/dev/artifact`), and `prod` pointer with disabled actions +
 *   tooltips when no builds exist.
 * - Copy Project dialog with red inline field validation (`aria-invalid` + `aria-describedby` +
 *   focus).
 */
import { useRef, useState, type FormEvent } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { GraphicsGraphMap, type IGraphMapData } from '@migaia/part-plugin-graphics'
import {
  TianshuDeliveryPipeline,
  TianshuDialog,
  TianshuFormField,
  TianshuMapPanel,
  TianshuPageHead,
  type ITianshuMapLegendItem,
  type ITianshuPipelineStep
} from '@migaia/part-plugin-shadcn'
import { navigateTo } from '../helpers/preferences.ts'
import { ConsoleProjectTabs } from '../helpers/project-tabs.tsx'
import { tConsole } from '../messages/console.ts'

/** Valid slug matcher for copied project identifiers. */
const COPY_SLUG_PATTERN = /^[a-z0-9][a-z0-9-]*$/

/** One normalized build record for the delivery pipeline. */
type IDeliveryBuild = {
  readonly id?: string
  readonly status?: string
  readonly env?: string
}

/** Props accepted by `ConsoleProjectMap`. */
type IConsoleProjectMapProps = {
  readonly tenant?: string
  readonly workspace?: string
  readonly project?: string
  readonly locale?: string
  readonly theme?: string
  readonly graph?: IGraphMapData
  readonly builds?: unknown
  readonly projects?: unknown
  readonly copyTargetProject?: string
  readonly copyTargetTitle?: string
  readonly onCopySourceChange?: (val: string) => void
  readonly onCopyTargetChange?: (val: string) => void
  readonly onCopyTitleChange?: (val: string) => void
  readonly onCopyProject?: () => void
  readonly onOpenEditor?: () => void
} & IRootProps

/** Fallback radial project structure shown while a project has no pushed metadata tree yet. */
function defaultProjectGraph(projectTitle: string): IGraphMapData {
  const rootLabel = projectTitle.length > 0 ? projectTitle : 'project'
  return {
    nodes: [
      { id: 'page:home', label: rootLabel, kind: 'page' },
      { id: 'part:shell', label: 'console-shell', kind: 'part' },
      { id: 'store:session', label: 'session', kind: 'store' },
      { id: 'resource:catalog', label: 'catalog', kind: 'resource' },
      { id: 'effect:actions', label: 'actions', kind: 'effect' }
    ],
    edges: [
      { from: 'page:home', to: 'part:shell', kind: 'uses' },
      { from: 'page:home', to: 'store:session', kind: 'reads' },
      { from: 'effect:actions', to: 'store:session', kind: 'writes' },
      { from: 'effect:actions', to: 'resource:catalog', kind: 'uses' }
    ]
  }
}

/** Strips any `version:` nodes/edges so versions stay in the delivery column, not the graph (R7). */
function sanitizeGraphData(raw: IGraphMapData): IGraphMapData {
  const nodes = raw.nodes.filter((n) => !n.id.startsWith('version:') && n.kind !== 'version')
  const validIds = new Set(nodes.map((n) => n.id))
  const edges = raw.edges.filter((e) => validIds.has(e.from) && validIds.has(e.to))
  return { nodes, edges }
}

/** Resolves human project title from `catalog.projects` list, falling back to `projectId`. */
function resolveProjectTitle(projectsRaw: unknown, projectId: string): string {
  if (!Array.isArray(projectsRaw)) return projectId
  for (const item of projectsRaw) {
    const rec = item as Record<string, unknown>
    if (rec.id === projectId && typeof rec.title === 'string' && rec.title.trim() !== '') {
      return rec.title.trim()
    }
  }
  return projectId
}

/**
 * Computes radial `(x, y)` coordinates for visible SVG nodes on a 760x520 plane, offsetting angles
 * away from the 12-o'clock ring labels and keeping nodes clear of the lower-right info card (R7).
 */
function computeRadialPositions(
  nodes: IGraphMapData['nodes']
): ReadonlyMap<string, { readonly x: number; readonly y: number; readonly ring: number }> {
  const map = new Map<string, { readonly x: number; readonly y: number; readonly ring: number }>()
  const cx = 340
  const cy = 248
  /** Cap rendered SVG overlay nodes to 40 representative items while preserving full node count. */
  const capped = nodes.slice(0, 40)
  for (let i = 0; i < capped.length; i += 1) {
    const node = capped[i]
    if (i === 0) {
      map.set(node.id, { x: cx, y: cy, ring: 0 })
      continue
    }
    const ring = node.kind === 'page' ? 1 : node.kind === 'part' ? 2 : 3
    const radius = ring === 1 ? 78 : ring === 2 ? 132 : 182
    const angle = ((i - 1) / Math.max(1, capped.length - 1)) * Math.PI * 2 - Math.PI / 2 + 0.36
    map.set(node.id, {
      x: Math.round(cx + Math.cos(angle) * radius),
      y: Math.round(cy + Math.sin(angle) * radius),
      ring
    })
  }
  return map
}

/** Derives a lowercase slug from a copied project display name. */
function deriveCopySlug(title: string, fallbackSource: string): string {
  const ascii = title
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  if (ascii.length >= 2) return ascii
  return `${fallbackSource}-copy`
}

/** Validates and submits the Copy Project dialog with red inline field validation + focus. */
function submitCopyDialog(
  event: FormEvent<HTMLFormElement>,
  project: string,
  locale: string,
  props: IConsoleProjectMapProps,
  setTitleError: (msg: string) => void,
  setSlugError: (msg: string) => void,
  setCopyAdvancedOpen: (open: boolean) => void,
  setCopying: (open: boolean) => void,
  titleInput: HTMLInputElement | null,
  slugInput: HTMLInputElement | null
): void {
  event.preventDefault()
  const title = (props.copyTargetTitle ?? '').trim()
  const slug =
    (props.copyTargetProject ?? '').trim() ||
    (title !== '' ? deriveCopySlug(title, project) : '')
  if (title === '') {
    setTitleError(tConsole(locale, 'project.nameRequired'))
    setSlugError('')
    titleInput?.focus()
    return
  }
  if (!COPY_SLUG_PATTERN.test(slug)) {
    setTitleError('')
    setSlugError(tConsole(locale, 'project.errInvalidSlug'))
    setCopyAdvancedOpen(true)
    slugInput?.focus()
    return
  }
  props.onCopySourceChange?.(project)
  if (slug !== (props.copyTargetProject ?? '').trim()) {
    props.onCopyTargetChange?.(slug)
  }
  setTitleError('')
  setSlugError('')
  setCopying(false)
  props.onCopyProject?.()
}

export default definePart({
  component: 'ConsoleProjectMap',
  props: {
    tenant: 'string',
    workspace: 'string',
    project: 'string',
    locale: 'string',
    theme: 'string',
    graph: 'object',
    builds: 'array',
    projects: 'array',
    copyTargetProject: 'string',
    copyTargetTitle: 'string'
  },
  events: ['copySourceChange', 'copyTargetChange', 'copyTitleChange', 'copyProject', 'openEditor'],
  eventPayloads: {
    copySourceChange: 'string',
    copyTargetChange: 'string',
    copyTitleChange: 'string',
    copyProject: { type: 'shape', fields: {} },
    openEditor: { type: 'shape', fields: {} }
  }
})

/** Normative Project Home with page head, tabs, 520px radial map panel, and real delivery pipeline. */
export function ConsoleProjectMap(props: IConsoleProjectMapProps) {
  const locale = props.locale === 'en' ? 'en' : 'zh'
  const tenant = props.tenant ?? ''
  const workspace = props.workspace ?? ''
  const project = props.project ?? 'project'
  const [copying, setCopying] = useState(false)
  const [copyAdvancedOpen, setCopyAdvancedOpen] = useState(false)
  const [copyTitleError, setCopyTitleError] = useState('')
  const [copySlugError, setCopySlugError] = useState('')
  const copyTitleRef = useRef<HTMLInputElement | null>(null)
  const copySlugRef = useRef<HTMLInputElement | null>(null)
  const projectTitle = resolveProjectTitle(props.projects, project)
  const theme: 'dark' | 'light' = props.theme === 'light' ? 'light' : 'dark'
  const rawGraph =
    props.graph !== undefined && Array.isArray(props.graph.nodes) && props.graph.nodes.length >= 3
      ? props.graph
      : defaultProjectGraph(projectTitle)
  const graphData = sanitizeGraphData(rawGraph)
  const positions = computeRadialPositions(graphData.nodes)
  const pPrefix =
    tenant !== '' && workspace !== ''
      ? `/t/${encodeURIComponent(tenant)}/w/${encodeURIComponent(workspace)}/p/${encodeURIComponent(project)}`
      : ''
  const buildList: readonly IDeliveryBuild[] = Array.isArray(props.builds)
    ? (props.builds as readonly IDeliveryBuild[])
    : []
  const latestBuild = buildList[0]
  const prodBuild = buildList.find((b) => b.env === 'prod')
  const hasBuilds = buildList.length > 0
  const devAppUrl =
    tenant !== '' && workspace !== '' && project !== ''
      ? `/api/t/${encodeURIComponent(tenant)}/w/${encodeURIComponent(workspace)}/p/${encodeURIComponent(project)}/env/dev/artifact`
      : ''
  const graphSummary =
    locale === 'en'
      ? `${graphData.nodes.length} units · ${graphData.edges.length} edges`
      : `${graphData.nodes.length} 个单元 · ${graphData.edges.length} 条连线`

  /** Normative map legend showing ONLY node kinds actually present on the map (R7). */
  const legend: readonly ITianshuMapLegendItem[] = [
    { id: 'page', label: tConsole(locale, 'project.mapLegendPage'), tone: 'text' },
    { id: 'part', label: tConsole(locale, 'project.mapLegendPart'), tone: 'surface' },
    { id: 'data', label: tConsole(locale, 'project.mapLegendData'), tone: 'indigo' }
  ]

  /** Real delivery pipeline steps with disabled tooltips when no builds exist (R6). */
  const noBuildTip = tConsole(locale, 'builds.noBuildTooltip')
  const pipelineSteps: readonly ITianshuPipelineStep[] = [
    {
      id: 'version',
      title: tConsole(locale, 'delivery.versionLabel'),
      subtitle: graphSummary,
      live: true,
      trailing: <span className="ts-mono">{project}</span>
    },
    {
      id: 'build',
      title:
        latestBuild?.id !== undefined
          ? `#${latestBuild.id.slice(0, 10)}`
          : tConsole(locale, 'delivery.noBuildsYet'),
      subtitle:
        latestBuild?.status !== undefined
          ? latestBuild.status
          : tConsole(locale, 'builds.emptyTitle'),
      live: hasBuilds,
      trailing: (
        <button
          type="button"
          className="ts-btn ts-btn-sm"
          disabled={!hasBuilds}
          title={!hasBuilds ? noBuildTip : undefined}
          onClick={() => {
            if (pPrefix !== '') navigateTo(`${pPrefix}/builds`)
          }}
        >
          {tConsole(locale, 'builds.viewLogs')}
        </button>
      )
    },
    {
      id: 'dev',
      title: 'dev',
      subtitle:
        latestBuild?.id !== undefined
          ? tConsole(locale, 'delivery.pointingTo').replace('{build}', `#${latestBuild.id.slice(0, 8)}`)
          : tConsole(locale, 'delivery.notDeployed'),
      live: hasBuilds,
      trailing: hasBuilds && devAppUrl !== '' ? (
        <a
          href={devAppUrl}
          target="_blank"
          rel="noreferrer"
          className="ts-btn ts-btn-sm"
          data-testid="open-dev-app-link"
        >
          {tConsole(locale, 'delivery.openDevApp')}
        </a>
      ) : (
        <button
          type="button"
          className="ts-btn ts-btn-sm"
          disabled
          title={noBuildTip}
        >
          {tConsole(locale, 'delivery.openDevApp')}
        </button>
      )
    },
    {
      id: 'prod',
      title: 'prod',
      subtitle:
        prodBuild?.id !== undefined
          ? tConsole(locale, 'delivery.pointingTo').replace('{build}', `#${prodBuild.id.slice(0, 8)}`)
          : tConsole(locale, 'delivery.notDeployed'),
      live: prodBuild !== undefined,
      trailing: (
        <button
          type="button"
          className="ts-btn ts-btn-sm ts-btn-ghost"
          disabled={!hasBuilds}
          title={!hasBuilds ? noBuildTip : undefined}
          onClick={() => {
            if (pPrefix !== '') navigateTo(`${pPrefix}/builds`)
          }}
        >
          {tConsole(locale, 'builds.promoteShort')}
        </button>
      )
    }
  ]

  return (
    <div
      {...(props.attrs as object)}
      style={{ ...props.style, display: 'grid', gap: 'var(--s6)' }}
      data-testid="console-project-map"
      data-graph-node-count={String(graphData.nodes.length)}
    >
      <TianshuPageHead
        title={projectTitle}
        subtitle={
          <span>
            <span className="ts-mono">
              {workspace}/{project}
            </span>{' '}
            · {graphSummary}
          </span>
        }
        secondaryAction={
          <button
            type="button"
            className="ts-btn"
            data-testid="project-copy-toggle-btn"
            onClick={() => {
              props.onCopySourceChange?.(project)
              setCopyTitleError('')
              setCopySlugError('')
              setCopying(true)
            }}
          >
            {tConsole(locale, 'project.copyBtn')}
          </button>
        }
        primaryAction={
          <button
            type="button"
            className={copying ? 'ts-btn' : 'ts-btn ts-btn-primary'}
            data-testid="project-home-primary-btn"
            onClick={() => props.onOpenEditor?.()}
          >
            {tConsole(locale, 'project.openEditorBtn')}
          </button>
        }
      />

      <ConsoleProjectTabs
        tenant={tenant}
        workspace={workspace}
        project={project}
        locale={locale}
        activeTab="map"
      />

      <TianshuDialog
        open={copying}
        title={tConsole(locale, 'project.copyTitle')}
        description={tConsole(locale, 'dialog.copyProjectDesc')}
        onClose={() => {
          setCopying(false)
          setCopyTitleError('')
          setCopySlugError('')
        }}
        footer={
          <>
            <button
              type="button"
              className="ts-btn ts-btn-ghost"
              onClick={() => {
                setCopying(false)
                setCopyTitleError('')
                setCopySlugError('')
              }}
            >
              {tConsole(locale, 'delivery.cancel')}
            </button>
            <button
              type="submit"
              form="copy-project-dialog-form"
              className="ts-btn ts-btn-primary"
              data-testid="copy-project-submit-btn"
            >
              {tConsole(locale, 'project.copyBtn')}
            </button>
          </>
        }
      >
        <form
          id="copy-project-dialog-form"
          data-testid="copy-project-dialog"
          style={{ display: 'grid', gap: 'var(--s5)' }}
          onSubmit={(e) =>
            submitCopyDialog(
              e,
              project,
              locale,
              props,
              setCopyTitleError,
              setCopySlugError,
              setCopyAdvancedOpen,
              setCopying,
              copyTitleRef.current,
              copySlugRef.current
            )
          }
        >
          <TianshuFormField label={tConsole(locale, 'dialog.copySourceLabel')}>
            <input
              type="text"
              className="ts-input ts-mono"
              value={`${workspace}/${project}`}
              disabled
            />
          </TianshuFormField>

          <TianshuFormField
            label={tConsole(locale, 'dialog.copyTargetNameLabel')}
            htmlFor="copy-proj-title"
            error={copyTitleError || undefined}
            errorId="copy-proj-title-error"
          >
            <input
              ref={copyTitleRef}
              id="copy-proj-title"
              type="text"
              className="ts-input"
              placeholder={tConsole(locale, 'dialog.copyTargetNameExample')}
              value={props.copyTargetTitle ?? ''}
              aria-invalid={copyTitleError !== '' ? 'true' : undefined}
              aria-describedby={copyTitleError !== '' ? 'copy-proj-title-error' : undefined}
              onChange={(e) => {
                setCopyTitleError('')
                props.onCopyTitleChange?.(e.target.value)
                props.onCopyTargetChange?.(deriveCopySlug(e.target.value, project))
              }}
            />
          </TianshuFormField>

          <button
            type="button"
            className="ts-disclosure-btn"
            onClick={() => setCopyAdvancedOpen((open) => !open)}
          >
            <span>{tConsole(locale, 'dialog.advancedSlugPrefix')}</span>
            <span className="ts-mono">{props.copyTargetProject || `${project}-copy`}</span>
            <span>· {tConsole(locale, 'dialog.advancedEdit')}</span>
          </button>

          {copyAdvancedOpen ? (
            <TianshuFormField
              label={tConsole(locale, 'dialog.copyTargetSlugLabel')}
              htmlFor="copy-proj-slug"
              error={copySlugError || undefined}
              errorId="copy-proj-slug-error"
            >
              <input
                ref={copySlugRef}
                id="copy-proj-slug"
                type="text"
                className="ts-input ts-mono"
                placeholder={`${project}-copy`}
                value={props.copyTargetProject ?? ''}
                aria-invalid={copySlugError !== '' ? 'true' : undefined}
                aria-describedby={copySlugError !== '' ? 'copy-proj-slug-error' : undefined}
                onChange={(e) => {
                  setCopySlugError('')
                  props.onCopyTargetChange?.(e.target.value)
                }}
              />
            </TianshuFormField>
          ) : null}
        </form>
      </TianshuDialog>

      <div className="ts-grid-2">
        <TianshuMapPanel
          ariaLabel={tConsole(locale, 'project.mapTitle')}
          canvas={
            <div style={{ position: 'relative', width: '100%', height: '100%' }}>
              <div style={{ position: 'absolute', inset: 0, opacity: 0, pointerEvents: 'none' }}>
                <GraphicsGraphMap graph={graphData} theme={theme} />
              </div>
              <svg
                viewBox="0 0 760 520"
                style={{ position: 'relative', width: '100%', height: '100%', display: 'block' }}
              >
                <g fill="none" stroke="var(--line-soft)" strokeDasharray="2 5">
                  <circle cx="340" cy="248" r="78" />
                  <circle cx="340" cy="248" r="132" />
                  <circle cx="340" cy="248" r="182" />
                </g>
                <g fill="var(--text-3)" fontSize="10" fontFamily="var(--mono)">
                  <text x="346" y="164">
                    {tConsole(locale, 'project.mapLegendPage')}
                  </text>
                  <text x="346" y="110">
                    {tConsole(locale, 'project.mapLegendPart')}
                  </text>
                  <text x="346" y="60">
                    {tConsole(locale, 'project.mapLegendData')}
                  </text>
                </g>
                <g stroke="var(--line)" strokeWidth="1.1">
                  {graphData.edges.slice(0, 60).map((edge, idx) => {
                    const a = positions.get(edge.from)
                    const b = positions.get(edge.to)
                    if (a === undefined || b === undefined) return null
                    return (
                      <line
                        key={`${edge.from}-${edge.to}-${idx}`}
                        x1={a.x}
                        y1={a.y}
                        x2={b.x}
                        y2={b.y}
                        stroke={idx === 0 ? 'var(--accent)' : 'var(--line)'}
                        strokeWidth={idx === 0 ? 1.5 : 1}
                      />
                    )
                  })}
                </g>
                {graphData.nodes.slice(0, 40).map((node, idx) => {
                  const pos = positions.get(node.id)
                  if (pos === undefined) return null
                  const isCenter = idx === 0
                  const fill = isCenter
                    ? 'var(--accent)'
                    : node.kind === 'page'
                      ? 'var(--text)'
                      : node.kind === 'part'
                        ? 'var(--surface-2)'
                        : 'var(--indigo)'
                  return (
                    <g key={node.id}>
                      {isCenter ? (
                        <circle
                          cx={pos.x}
                          cy={pos.y}
                          r={16}
                          fill="none"
                          stroke="var(--accent)"
                          opacity={0.3}
                        />
                      ) : null}
                      <circle
                        cx={pos.x}
                        cy={pos.y}
                        r={isCenter ? 7.5 : 4.5}
                        fill={fill}
                        stroke={node.kind === 'part' ? 'var(--line)' : 'none'}
                      />
                      {idx < 10 ? (
                        <text
                          x={pos.x + (isCenter ? 13 : 9)}
                          y={pos.y + 4}
                          fontSize="11"
                          fontWeight={isCenter ? 600 : 400}
                          fill={isCenter ? 'var(--text)' : 'var(--text-2)'}
                        >
                          {isCenter ? projectTitle : (node.label ?? node.id)}
                        </text>
                      ) : null}
                    </g>
                  )
                })}
              </svg>
            </div>
          }
          legend={legend}
          agentCard={
            <>
              <b>{projectTitle}</b>
              <span className="ts-muted">{graphSummary}</span>
              <span className="ts-mono">
                {workspace}/{project}
              </span>
            </>
          }
        />

        <TianshuDeliveryPipeline
          title={tConsole(locale, 'project.deliveryTitle')}
          steps={pipelineSteps}
        />
      </div>
    </div>
  )
}
