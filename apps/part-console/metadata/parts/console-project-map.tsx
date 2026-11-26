/** Normative Project Home view (`console-project-map`). */
import { useState } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import {
  GraphicsGraphMap,
  GraphicsPulse,
  GraphicsTrail,
  type IGraphMapData
} from '@migaia/part-plugin-graphics'
import {
  TianshuDeliveryPipeline,
  TianshuMapPanel,
  TianshuPageHead
} from '@migaia/part-plugin-shadcn'
import { buildProjectPipelineSteps, CopyProjectDialog } from '../helpers/console-dialogs.tsx'
import {
  buildMapLegend,
  defaultProjectGraph,
  formatGraphSummary,
  resolveProjectTitle,
  sanitizeGraphData,
  type IDeliveryBuild
} from '../helpers/project-map-data.ts'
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
  readonly onOpenEditor?: () => void
} & IRootProps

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

/** Normative Project Home with radial map, graphics highlights, and real delivery pipeline. */
export function ConsoleProjectMap(props: IConsoleProjectMapProps) {
  const locale = props.locale === 'en' ? 'en' : 'zh'
  const tenant = props.tenant ?? ''
  const workspace = props.workspace ?? ''
  const project = props.project ?? 'project'
  const [copying, setCopying] = useState(false)
  const projectTitle = resolveProjectTitle(props.projects, project)
  const theme: 'dark' | 'light' = props.theme === 'light' ? 'light' : 'dark'
  const rawGraph =
    props.graph !== undefined && Array.isArray(props.graph.nodes) && props.graph.nodes.length >= 3
      ? props.graph
      : defaultProjectGraph(projectTitle)
  const graphData = sanitizeGraphData(rawGraph)
  const pPrefix = tenant !== '' && workspace !== '' ? `/t/${encodeURIComponent(tenant)}/w/${encodeURIComponent(workspace)}/p/${encodeURIComponent(project)}` : ''
  const buildList: readonly IDeliveryBuild[] = Array.isArray(props.builds) ? (props.builds as readonly IDeliveryBuild[]) : []
  const devAppUrl = tenant !== '' && workspace !== '' && project !== '' ? `/api/t/${encodeURIComponent(tenant)}/w/${encodeURIComponent(workspace)}/p/${encodeURIComponent(project)}/env/dev/artifact` : ''
  const graphSummary = formatGraphSummary(graphData.nodes.length, graphData.edges.length, locale)
  const legend = buildMapLegend(locale)
  const primaryBtnClass = copying ? 'ts-btn' : 'ts-btn ts-btn-primary'
  const pipelineSteps = buildProjectPipelineSteps({ locale, project, pPrefix, devAppUrl, graphSummary, buildList })

  return (
    <div {...(props.attrs as object)} style={{ ...props.style, display: 'grid', gap: 'var(--s6)' }} data-testid="console-project-map" data-graph-node-count={String(graphData.nodes.length)}>
      <TianshuPageHead
        title={projectTitle}
        subtitle={<span><span className="ts-mono">{workspace}/{project}</span> · {graphSummary}</span>}
        secondaryAction={<button type="button" className="ts-btn" data-testid="project-copy-toggle-btn" onClick={() => { props.onCopySourceChange?.(project); setCopying(true) }}>{tConsole(locale, 'project.copyBtn')}</button>}
        primaryAction={<button type="button" className={primaryBtnClass} data-testid="project-home-primary-btn" onClick={() => props.onOpenEditor?.()}>{tConsole(locale, 'project.openEditorBtn')}</button>}
      />
      <ConsoleProjectTabs tenant={tenant} workspace={workspace} project={project} locale={locale} activeTab="map" />
      <CopyProjectDialog
        open={copying}
        locale={locale}
        project={project}
        copyTargetTitle={props.copyTargetTitle}
        copyTargetProject={props.copyTargetProject}
        onClose={() => setCopying(false)}
        onCopyTitleChange={props.onCopyTitleChange}
        onCopyTargetChange={props.onCopyTargetChange}
        onCopyProject={props.onCopyProject}
      />
      <div className="ts-split-2">
        <TianshuMapPanel
          legend={legend}
          agentCard={<><div className="ts-map-info-title">{projectTitle}</div><div className="ts-map-info-sub">{graphSummary}</div><div className="ts-mono" style={{ marginTop: 'var(--s1)' }}>{workspace}/{project}</div></>}
          canvas={
            <div style={{ position: 'relative', width: '100%', height: '520px' }}>
              <GraphicsGraphMap graph={graphData} theme={theme} height={520} />
              <GraphicsTrail speed={0.5} showHuman={false} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none', opacity: 0.35 }} />
              <GraphicsPulse trigger={graphData.nodes.length} x={0.5} y={0.5} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }} />
            </div>
          }
        />
        <TianshuDeliveryPipeline title={tConsole(locale, 'project.deliveryTitle')} steps={pipelineSteps} />
      </div>
    </div>
  )
}
