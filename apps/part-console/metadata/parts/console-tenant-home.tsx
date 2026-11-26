/** Normative Tenant Home dashboard (`console-tenant-home`). */
import { useState } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { GraphicsRadialMap, GraphicsSheen } from '@migaia/part-plugin-graphics'
import {
  TianshuActivityTimeline,
  TianshuEmptyState,
  TianshuPageHead,
  TianshuProjectCard,
  TianshuStatStrip,
  type ITianshuStatItem
} from '@migaia/part-plugin-shadcn'
import { CreateWorkspaceDialog } from '../helpers/console-dialogs.tsx'
import {
  normalizeHomeActivity,
  normalizeHomeProjects,
  normalizeHomeWorkspaces,
  parseTenantContext
} from '../helpers/home-views-data.ts'
import { navigateTo } from '../helpers/preferences.ts'
import { tConsole } from '../messages/console.ts'

/** Props accepted by `ConsoleTenantHome`. */
type IConsoleTenantHomeProps = {
  readonly tenant?: string
  readonly displayName?: string
  readonly email?: string
  readonly locale?: string
  readonly me?: unknown
  readonly workspaces?: unknown
  readonly projects?: unknown
  readonly audit?: unknown
  readonly newWorkspaceId?: string
  readonly newWorkspaceTitle?: string
  readonly onWorkspaceIdChange?: (val: string) => void
  readonly onWorkspaceTitleChange?: (val: string) => void
  readonly onCreateWorkspace?: () => void
} & IRootProps

export default definePart({
  component: 'ConsoleTenantHome',
  props: {
    tenant: 'string',
    displayName: 'string',
    email: 'string',
    locale: 'string',
    me: 'object',
    workspaces: 'array',
    projects: 'array',
    audit: 'array',
    newWorkspaceId: 'string',
    newWorkspaceTitle: 'string'
  },
  events: ['workspaceIdChange', 'workspaceTitleChange', 'createWorkspace'],
  eventPayloads: {
    workspaceIdChange: 'string',
    workspaceTitleChange: 'string',
    createWorkspace: { type: 'shape', fields: {} }
  }
})

/** Normative Tenant Home dashboard with stats, workspace cards, activity, and Create Dialog. */
export function ConsoleTenantHome(props: IConsoleTenantHomeProps) {
  const locale = props.locale === 'en' ? 'en' : 'zh'
  const tenant = props.tenant ?? ''
  const [creatingWorkspace, setCreatingWorkspace] = useState(false)
  const { tenantName, demoTenantId } = parseTenantContext(props.me, tenant, props.displayName ?? '', props.email ?? '', locale)
  const workspaces = normalizeHomeWorkspaces(props.workspaces)
  const projects = normalizeHomeProjects(props.projects, workspaces[0]?.id ?? '')
  const activity = normalizeHomeActivity(props.audit, locale)
  const stats: readonly ITianshuStatItem[] = [
    { id: 'workspaces', label: tConsole(locale, 'tenant.statWorkspaces'), value: workspaces.length },
    { id: 'projects', label: tConsole(locale, 'tenant.statProjects'), value: projects.length },
    { id: 'builds', label: tConsole(locale, 'tenant.statBuilds'), value: projects.length },
    { id: 'activity', label: tConsole(locale, 'tenant.statActivity'), value: activity.length }
  ]
  const settingsPath = `/t/${encodeURIComponent(tenant)}/settings`
  const isEmpty = workspaces.length === 0
  const showExploreDemo = isEmpty && demoTenantId !== '' && demoTenantId !== tenant
  const headBtnClass = creatingWorkspace || isEmpty ? 'ts-btn' : 'ts-btn ts-btn-primary'
  const emptyBtnClass = creatingWorkspace ? 'ts-btn' : 'ts-btn ts-btn-primary'

  return (
    <div {...(props.attrs as object)} style={{ ...props.style, display: 'grid', gap: 'var(--s6)' }} data-testid="console-tenant-home">
      <TianshuPageHead
        title={tenantName}
        subtitle={tConsole(locale, 'tenant.homeSubtitle')}
        secondaryAction={<button type="button" className="ts-btn" onClick={() => navigateTo(settingsPath)}>{tConsole(locale, 'nav.tenantSettings')}</button>}
        primaryAction={<button type="button" className={headBtnClass} data-testid="tenant-home-primary-btn" onClick={() => setCreatingWorkspace(true)}>{tConsole(locale, 'workspace.createBtn')}</button>}
      />
      <TianshuStatStrip items={stats} />
      <div className="ts-grid-2">
        <div style={{ display: 'grid', gap: 'var(--s4)' }}>
          <h2 className="ts-sec-title">{tConsole(locale, 'nav.workspaces')} <span className="ts-faint ts-num">{workspaces.length}</span></h2>
          {isEmpty ? (
            <div style={{ position: 'relative', overflow: 'hidden', borderRadius: 'var(--r-panel)' }}>
              <GraphicsRadialMap dimmed={true} rings={3} nodes={5} edges={4} animate={false} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none', opacity: 0.45 }} />
              <TianshuEmptyState
                title={tConsole(locale, 'nav.workspaces')}
                description={tConsole(locale, 'tenant.emptyWorkspaces')}
                primaryAction={
                  <div style={{ display: 'flex', gap: 'var(--s2)', justifyContent: 'center' }}>
                    {showExploreDemo ? <button type="button" className="ts-btn" data-testid="explore-demo-btn" onClick={() => navigateTo(`/t/${encodeURIComponent(demoTenantId)}`)}>{tConsole(locale, 'tenant.exploreDemoBtn')}</button> : null}
                    <button type="button" className={emptyBtnClass} onClick={() => setCreatingWorkspace(true)}>{tConsole(locale, 'workspace.createBtn')}</button>
                  </div>
                }
              />
            </div>
          ) : (
            <div className="ts-cards">
              {workspaces.map((ws) => {
                const wsProjects = projects.filter((p) => p.workspace === ws.id)
                const wsPath = `/t/${encodeURIComponent(tenant)}/w/${encodeURIComponent(ws.id)}`
                return (
                  <div key={ws.id} style={{ position: 'relative', overflow: 'hidden', borderRadius: 'var(--r-panel)' }}>
                    <GraphicsSheen intensity={0.22} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }} />
                    <TianshuProjectCard
                      title={ws.title}
                      slug={ws.id}
                      statusLabel={tConsole(locale, 'nav.workspaces')}
                      statusTone="ok"
                      rows={wsProjects.length > 0 ? wsProjects.map((proj) => ({ id: proj.id, tone: 'accent' as const, title: proj.title, subtitle: `${ws.id}/${proj.id}`, tag: 'dev', onClick: () => navigateTo(`${wsPath}/p/${encodeURIComponent(proj.id)}`) })) : [{ id: `${ws.id}-empty`, title: tConsole(locale, 'project.empty'), tag: '—' }]}
                      footerLeft={`${wsProjects.length} ${tConsole(locale, 'nav.projects')}`}
                      onClick={() => navigateTo(wsPath)}
                    />
                  </div>
                )
              })}
            </div>
          )}
        </div>
        <TianshuActivityTimeline title={tConsole(locale, 'tenant.recentActivity')} items={activity} emptyText={tConsole(locale, 'audit.empty')} />
      </div>
      <CreateWorkspaceDialog
        open={creatingWorkspace}
        locale={locale}
        title={props.newWorkspaceTitle}
        slug={props.newWorkspaceId}
        onClose={() => setCreatingWorkspace(false)}
        onTitleChange={props.onWorkspaceTitleChange}
        onSlugChange={props.onWorkspaceIdChange}
        onCreate={props.onCreateWorkspace}
      />
    </div>
  )
}
