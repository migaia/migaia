/**
 * Normative Project Home view (`console-project-map`) built on shared `@migaia/part-plugin-shadcn`
 * components (`TianshuPageHead`, `TianshuMapPanel`, `TianshuDeliveryPipeline`) and read-only
 * `GraphicsGraphMap` from `@migaia/part-plugin-graphics`: human project title, single primary "Open
 * in editor" action (launches real `editor.launch` ticket), clean collapsible Copy Project action
 * (zero raw leftover forms), project tabs, 520px radial map panel with live `GraphicsGraphMap` +
 * radial SVG constellation, and connected delivery pipeline.
 */
import { useState, type FormEvent } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { GraphicsGraphMap, type IGraphMapData } from '@migaia/part-plugin-graphics'
import {
  TianshuAlert,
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
} & IRootProps

/** Fallback radial project structure shown while a project has no pushed metadata tree yet. */
function defaultProjectGraph(projectTitle: string): IGraphMapData {
  /** Display label for the central project node. */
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

/** Computes radial `(x, y)` coordinates for each graph node on a 760x520 SVG plane. */
function computeRadialPositions(
  nodes: IGraphMapData['nodes']
): ReadonlyMap<string, { readonly x: number; readonly y: number; readonly ring: number }> {
  /** Positioned node map keyed by node id. */
  const map = new Map<string, { readonly x: number; readonly y: number; readonly ring: number }>()
  const cx = 380
  const cy = 260
  for (let i = 0; i < nodes.length; i += 1) {
    const node = nodes[i]
    if (i === 0) {
      map.set(node.id, { x: cx, y: cy, ring: 0 })
      continue
    }
    const ring = node.kind === 'page' ? 1 : node.kind === 'part' ? 2 : 3
    const radius = ring === 1 ? 88 : ring === 2 ? 152 : 210
    const angle = ((i - 1) / Math.max(1, nodes.length - 1)) * Math.PI * 2 - Math.PI / 4
    map.set(node.id, {
      x: Math.round(cx + Math.cos(angle) * radius),
      y: Math.round(cy + Math.sin(angle) * radius),
      ring
    })
  }
  return map
}

/** Requests a one-time `editor.launch` ticket from catalog and navigates to the live editor URL. */
async function launchEditorTicket(
  tenant: string,
  workspace: string,
  project: string,
  locale: string,
  setLaunchError: (msg: string) => void
): Promise<void> {
  if (tenant === '' || workspace === '' || project === '') return
  setLaunchError('')
  try {
    const res = await fetch(
      `/api/t/${encodeURIComponent(tenant)}/w/${encodeURIComponent(workspace)}/cmd/editor.launch`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ input: { project }, idempotencyKey: crypto.randomUUID() })
      }
    )
    const body = (await res.json().catch(() => undefined)) as
      | {
          readonly output?: { readonly url?: string }
          readonly error?: { readonly message?: string }
        }
      | undefined
    const url = body?.output?.url
    if (!res.ok || typeof url !== 'string' || url === '') {
      setLaunchError(body?.error?.message || tConsole(locale, 'project.openEditorError'))
      return
    }
    globalThis.window.location.assign(url)
  } catch {
    setLaunchError(tConsole(locale, 'project.openEditorError'))
  }
}

/** Valid slug matcher for copied project identifiers. */
const COPY_SLUG_PATTERN = /^[a-z0-9][a-z0-9-]*$/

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

/** Validates and submits the Copy Project dialog cleanly. */
function submitCopyDialog(
  event: FormEvent<HTMLFormElement>,
  project: string,
  locale: string,
  props: IConsoleProjectMapProps,
  setCopyError: (msg: string) => void,
  setCopying: (open: boolean) => void
): void {
  event.preventDefault()
  const title = (props.copyTargetTitle ?? '').trim()
  const slug =
    (props.copyTargetProject ?? '').trim() ||
    (title !== '' ? deriveCopySlug(title, project) : '')
  if (title === '') {
    setCopyError(tConsole(locale, 'project.nameRequired'))
    return
  }
  if (!COPY_SLUG_PATTERN.test(slug)) {
    setCopyError(tConsole(locale, 'project.errInvalidSlug'))
    return
  }
  props.onCopySourceChange?.(project)
  if (slug !== (props.copyTargetProject ?? '').trim()) {
    props.onCopyTargetChange?.(slug)
  }
  setCopyError('')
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
  events: ['copySourceChange', 'copyTargetChange', 'copyTitleChange', 'copyProject'],
  eventPayloads: {
    copySourceChange: 'string',
    copyTargetChange: 'string',
    copyTitleChange: 'string',
    copyProject: { type: 'shape', fields: {} }
  }
})

/** Normative Project Home with page head, tabs, 520px radial map panel, and delivery pipeline. */
export function ConsoleProjectMap(props: IConsoleProjectMapProps) {
  /** Active UI locale. */
  const locale = props.locale === 'en' ? 'en' : 'zh'
  /** Active route coordinates. */
  const tenant = props.tenant ?? ''
  const workspace = props.workspace ?? ''
  const project = props.project ?? 'project'
  /** Copy-project dialog toggle. */
  const [copying, setCopying] = useState(false)
  /** Whether the collapsed Advanced slug field is revealed in Copy Project dialog. */
  const [copyAdvancedOpen, setCopyAdvancedOpen] = useState(false)
  /** Validation error inside Copy Project dialog. */
  const [copyError, setCopyError] = useState('')
  /** Editor launch failure message if `editor.launch` fails. */
  const [launchError, setLaunchError] = useState('')
  /** Resolved human project title. */
  const projectTitle = resolveProjectTitle(props.projects, project)
  /** Active theme polarity forwarded to `GraphicsGraphMap`. */
  const theme: 'dark' | 'light' = props.theme === 'light' ? 'light' : 'dark'
  /** Server-side cached project graph when available and rich, falling back to default topology. */
  const graphData =
    props.graph !== undefined && Array.isArray(props.graph.nodes) && props.graph.nodes.length >= 3
      ? props.graph
      : defaultProjectGraph(projectTitle)
  /** Radial coordinates for the crisp vector constellation overlay. */
  const positions = computeRadialPositions(graphData.nodes)
  /** Encoded project route prefix. */
  const pPrefix =
    tenant !== '' && workspace !== ''
      ? `/t/${encodeURIComponent(tenant)}/w/${encodeURIComponent(workspace)}/p/${encodeURIComponent(project)}`
      : ''
  /** Build count from `catalog.builds`. */
  const buildCount = Array.isArray(props.builds) ? props.builds.length : 0
  /** Localized node/edge summary string. */
  const graphSummary =
    locale === 'en'
      ? `${graphData.nodes.length} units · ${graphData.edges.length} edges`
      : `${graphData.nodes.length} 个单元 · ${graphData.edges.length} 条连线`

  /** Normative map legend items. */
  const legend: readonly ITianshuMapLegendItem[] = [
    { id: 'page', label: tConsole(locale, 'project.mapLegendPage'), tone: 'text' },
    { id: 'part', label: tConsole(locale, 'project.mapLegendPart'), tone: 'surface' },
    { id: 'data', label: tConsole(locale, 'project.mapLegendData'), tone: 'indigo' },
    { id: 'agent', label: tConsole(locale, 'project.mapLegendAgent'), tone: 'accent' }
  ]

  /** Normative connected delivery pipeline steps (`version -> build -> dev -> prod`). */
  const pipelineSteps: readonly ITianshuPipelineStep[] = [
    {
      id: 'version',
      title: 'v1',
      subtitle: graphSummary,
      live: true,
      trailing: <span className="ts-mono">{project}</span>
    },
    {
      id: 'build',
      title: buildCount > 0 ? `build #${buildCount}` : tConsole(locale, 'delivery.emptyBuilds'),
      subtitle: tConsole(locale, 'nav.builds'),
      live: buildCount > 0,
      trailing: (
        <button
          type="button"
          className="ts-btn ts-btn-sm"
          onClick={() => {
            if (pPrefix !== '') navigateTo(`${pPrefix}/builds`)
          }}
        >
          {tConsole(locale, 'delivery.logsTitle')}
        </button>
      )
    },
    {
      id: 'dev',
      title: 'dev',
      subtitle: tConsole(locale, 'nav.materials'),
      live: buildCount > 0,
      trailing: (
        <button
          type="button"
          className="ts-btn ts-btn-sm"
          onClick={() => {
            if (pPrefix !== '') navigateTo(`${pPrefix}/materials`)
          }}
        >
          {tConsole(locale, 'delivery.promoteBtn')}
        </button>
      )
    },
    {
      id: 'prod',
      title: 'prod',
      subtitle: tConsole(locale, 'delivery.rollbackBtn'),
      live: false,
      trailing: (
        <button
          type="button"
          className="ts-btn ts-btn-sm ts-btn-ghost"
          onClick={() => {
            if (pPrefix !== '') navigateTo(`${pPrefix}/materials`)
          }}
        >
          {tConsole(locale, 'delivery.rollbackBtn')}
        </button>
      )
    }
  ]

  return (
    <div
      {...(props.attrs as object)}
      style={{ ...props.style, display: 'grid', gap: 'var(--s6)' }}
      data-testid="console-project-map"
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
              setCopying((open) => !open)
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
            onClick={() => {
              void launchEditorTicket(tenant, workspace, project, locale, setLaunchError)
            }}
          >
            {tConsole(locale, 'project.openEditorBtn')}
          </button>
        }
      />

      {launchError !== '' ? (
        <div data-testid="editor-launch-error">
          <TianshuAlert lead={tConsole(locale, 'auth.alertLead')} message={launchError} />
        </div>
      ) : null}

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
          setCopyError('')
        }}
        footer={
          <>
            <button
              type="button"
              className="ts-btn ts-btn-ghost"
              onClick={() => {
                setCopying(false)
                setCopyError('')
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
          onSubmit={(e) => submitCopyDialog(e, project, locale, props, setCopyError, setCopying)}
        >
          <TianshuFormField label={tConsole(locale, 'dialog.copySourceLabel')}>
            <input type="text" className="ts-input ts-mono" value={`${workspace}/${project}`} disabled />
          </TianshuFormField>

          <TianshuFormField label={tConsole(locale, 'dialog.copyTargetNameLabel')}>
            <input
              type="text"
              className="ts-input"
              placeholder={tConsole(locale, 'dialog.copyTargetNameExample')}
              value={props.copyTargetTitle ?? ''}
              onChange={(e) => {
                setCopyError('')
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
            <TianshuFormField label={tConsole(locale, 'dialog.copyTargetSlugLabel')}>
              <input
                type="text"
                className="ts-input ts-mono"
                placeholder={`${project}-copy`}
                value={props.copyTargetProject ?? ''}
                onChange={(e) => {
                  setCopyError('')
                  props.onCopyTargetChange?.(e.target.value)
                }}
              />
            </TianshuFormField>
          ) : null}

          {copyError !== '' ? (
            <div data-testid="copy-project-error">
              <TianshuAlert lead={tConsole(locale, 'dialog.copyErrorLead')} message={copyError} />
            </div>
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
                  <circle cx="380" cy="260" r="88" />
                  <circle cx="380" cy="260" r="152" />
                  <circle cx="380" cy="260" r="210" />
                </g>
                <g fill="var(--text-3)" fontSize="10" fontFamily="var(--mono)">
                  <text x="386" y="168">
                    {tConsole(locale, 'project.mapLegendPage')}
                  </text>
                  <text x="386" y="104">
                    {tConsole(locale, 'project.mapLegendPart')}
                  </text>
                  <text x="386" y="46">
                    {tConsole(locale, 'project.mapLegendData')}
                  </text>
                </g>
                <g stroke="var(--line)" strokeWidth="1.2">
                  {graphData.edges.map((edge, idx) => {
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
                        strokeWidth={idx === 0 ? 1.6 : 1}
                      />
                    )
                  })}
                </g>
                {graphData.nodes.map((node, idx) => {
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
                          r={18}
                          fill="none"
                          stroke="var(--accent)"
                          opacity={0.3}
                        />
                      ) : null}
                      <circle
                        cx={pos.x}
                        cy={pos.y}
                        r={isCenter ? 8 : 5.5}
                        fill={fill}
                        stroke={node.kind === 'part' ? 'var(--line)' : 'none'}
                      />
                      <text
                        x={pos.x + (isCenter ? 14 : 10)}
                        y={pos.y + 4}
                        fontSize="11"
                        fontWeight={isCenter ? 600 : 400}
                        fill={isCenter ? 'var(--text)' : 'var(--text-2)'}
                      >
                        {isCenter ? projectTitle : (node.label ?? node.id)}
                      </text>
                    </g>
                  )
                })}
              </svg>
            </div>
          }
          legend={legend}
          agentCard={
            <>
              <b>{tConsole(locale, 'project.agentCardTitle')}</b>
              <span className="ts-muted">{tConsole(locale, 'project.agentCardSub')}</span>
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
