/** Normative Workspace Home (`console-workspace-view`). */
import { useState } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { GraphicsRadialMap, GraphicsSheen } from '@migaia/part-plugin-graphics'
import {
  TianshuEmptyState,
  TianshuPageHead,
  TianshuProjectCard
} from '@migaia/part-plugin-shadcn'
import { CreateProjectDialog } from '../helpers/console-dialogs.tsx'
import {
  buildPresetCards,
  normalizeHomeProjects,
  normalizeHomeWorkspaces
} from '../helpers/home-views-data.ts'
import { navigateTo } from '../helpers/preferences.ts'
import { tConsole } from '../messages/console.ts'

/** Props accepted by `ConsoleWorkspaceView`. */
type IConsoleWorkspaceViewProps = {
  readonly tenant?: string
  readonly workspace?: string
  readonly locale?: string
  readonly workspaces?: unknown
  readonly projects?: unknown
  readonly presets?: unknown
  readonly newProjectId?: string
  readonly newProjectTitle?: string
  readonly newProjectPreset?: string
  readonly onProjectIdChange?: (val: string) => void
  readonly onProjectTitleChange?: (val: string) => void
  readonly onProjectPresetChange?: (val: string) => void
  readonly onCreateProject?: () => void
} & IRootProps

export default definePart({
  component: 'ConsoleWorkspaceView',
  props: {
    tenant: 'string',
    workspace: 'string',
    locale: 'string',
    workspaces: 'array',
    projects: 'array',
    presets: 'array',
    newProjectId: 'string',
    newProjectTitle: 'string',
    newProjectPreset: 'string'
  },
  events: ['projectIdChange', 'projectTitleChange', 'projectPresetChange', 'createProject'],
  eventPayloads: {
    projectIdChange: 'string',
    projectTitleChange: 'string',
    projectPresetChange: 'string',
    createProject: { type: 'shape', fields: {} }
  }
})

/** Normative Workspace Home with reference Create Project dialog and clickable project cards. */
export function ConsoleWorkspaceView(props: IConsoleWorkspaceViewProps) {
  const locale = props.locale === 'en' ? 'en' : 'zh'
  const tenant = props.tenant ?? ''
  const workspace = props.workspace ?? ''
  const workspaceTitle = normalizeHomeWorkspaces(props.workspaces).find((w) => w.id === workspace)?.title ?? workspace
  const projects = normalizeHomeProjects(props.projects, workspace)
  const presetCards = buildPresetCards(props.presets, locale)
  const [creating, setCreating] = useState(false)
  const selectedPreset = props.newProjectPreset || presetCards[0]?.id || 'nova-zinc'
  const wPrefix = `/t/${encodeURIComponent(tenant)}/w/${encodeURIComponent(workspace)}`
  const isEmpty = projects.length === 0
  const headBtnClass = creating || isEmpty ? 'ts-btn' : 'ts-btn ts-btn-primary'
  const emptyBtnClass = creating ? 'ts-btn' : 'ts-btn ts-btn-primary'

  return (
    <div {...(props.attrs as object)} style={{ ...props.style, display: 'grid', gap: 'var(--s6)' }} data-testid="console-workspace-view">
      <TianshuPageHead
        title={workspaceTitle}
        subtitle={tConsole(locale, 'workspace.subtitle')}
        primaryAction={<button type="button" className={headBtnClass} data-testid="workspace-create-project-btn" onClick={() => setCreating(true)}>{tConsole(locale, 'project.newBtn')}</button>}
      />
      <div style={{ display: 'grid', gap: 'var(--s4)' }}>
        <h2 className="ts-sec-title">{tConsole(locale, 'nav.projects')} <span className="ts-faint ts-num">{projects.length}</span></h2>
        {isEmpty ? (
          <div style={{ position: 'relative', overflow: 'hidden', borderRadius: 'var(--r-panel)' }}>
            <GraphicsRadialMap dimmed={true} rings={3} nodes={5} edges={4} animate={false} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none', opacity: 0.45 }} />
            <TianshuEmptyState
              title={tConsole(locale, 'nav.projects')}
              description={tConsole(locale, 'workspace.emptyProjects')}
              primaryAction={<button type="button" className={emptyBtnClass} onClick={() => setCreating(true)}>{tConsole(locale, 'project.newBtn')}</button>}
            />
          </div>
        ) : (
          <div className="ts-cards">
            {projects.map((proj) => {
              const pPath = `${wPrefix}/p/${encodeURIComponent(proj.id)}`
              return (
                <div key={proj.id} style={{ position: 'relative', overflow: 'hidden', borderRadius: 'var(--r-panel)' }}>
                  <GraphicsSheen intensity={0.22} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }} />
                  <TianshuProjectCard
                    title={proj.title}
                    slug={`${workspace}/${proj.id}`}
                    statusLabel={proj.preset ?? 'dev'}
                    statusTone="ok"
                    rows={[{ id: `${proj.id}-dev`, tone: 'accent', title: proj.title, subtitle: `${workspace}/${proj.id}`, tag: 'dev' }]}
                    onClick={() => navigateTo(pPath)}
                  />
                </div>
              )
            })}
          </div>
        )}
      </div>
      <CreateProjectDialog
        open={creating}
        locale={locale}
        title={props.newProjectTitle}
        slug={props.newProjectId}
        presetCards={presetCards}
        selectedPreset={selectedPreset}
        onClose={() => setCreating(false)}
        onTitleChange={props.onProjectTitleChange}
        onSlugChange={props.onProjectIdChange}
        onPresetChange={props.onProjectPresetChange}
        onCreate={props.onCreateProject}
      />
    </div>
  )
}
