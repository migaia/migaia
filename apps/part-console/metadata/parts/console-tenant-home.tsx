/**
 * Normative Tenant Home screen (`console-tenant-home`) built on shared `@migaia/part-plugin-shadcn`
 * components (`TianshuPageHead`, `TianshuStatStrip`, `TianshuProjectCard`,
 * `TianshuActivityTimeline`): displays human tenant name (never raw tenant ID), 4-column stat
 * strip, workspace/project cards with click navigation, single primary action ("Create workspace"
 * when empty), and recent activity timeline.
 */
import { useState, type FormEvent } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import {
  TianshuActivityTimeline,
  TianshuPageHead,
  TianshuProjectCard,
  TianshuStatStrip,
  type ITianshuActivityItem,
  type ITianshuStatItem
} from '@migaia/part-plugin-shadcn'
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

/** Normalized workspace record. */
type IWsItem = {
  readonly id: string
  readonly title: string
}

/** Normalized project record. */
type IProjItem = {
  readonly id: string
  readonly title: string
  readonly workspace: string
}

/** Extracts human tenant name from `catalog.me`, falling back to user display name (never raw ID). */
function resolveTenantDisplayName(
  meRaw: unknown,
  tenantId: string,
  displayName: string,
  email: string,
  fallback: string
): string {
  /** Unwrapped response envelope. */
  const root = meRaw as
    | {
        readonly output?: {
          readonly user?: { readonly displayName?: string; readonly email?: string }
          readonly tenants?: readonly Record<string, unknown>[]
        }
        readonly user?: { readonly displayName?: string; readonly email?: string }
        readonly tenants?: readonly Record<string, unknown>[]
      }
    | undefined
  /** Accessible tenant records. */
  const tenants = root?.output?.tenants ?? root?.tenants ?? []
  for (const item of tenants) {
    if (item.id === tenantId && typeof item.name === 'string' && item.name.trim() !== '') {
      if (item.name.trim() !== tenantId) return item.name.trim()
    }
  }
  const user = root?.output?.user ?? root?.user
  const name = displayName || user?.displayName || email || user?.email || ''
  return name.trim() !== '' ? name.trim() : fallback
}

/** Normalizes `catalog.workspaces` array into typed workspace rows. */
function normalizeWorkspaces(raw: unknown): readonly IWsItem[] {
  if (!Array.isArray(raw)) return []
  const out: IWsItem[] = []
  for (const item of raw) {
    const rec = item as Record<string, unknown>
    const id = typeof rec.id === 'string' ? rec.id : ''
    if (id === '') continue
    const title = typeof rec.title === 'string' && rec.title.trim() !== '' ? rec.title.trim() : id
    out.push({ id, title })
  }
  return out
}

/** Normalizes `catalog.projects` array into typed project rows. */
function normalizeProjects(raw: unknown, fallbackWs: string): readonly IProjItem[] {
  if (!Array.isArray(raw)) return []
  const out: IProjItem[] = []
  for (const item of raw) {
    const rec = item as Record<string, unknown>
    const id = typeof rec.id === 'string' ? rec.id : ''
    if (id === '') continue
    const title = typeof rec.title === 'string' && rec.title.trim() !== '' ? rec.title.trim() : id
    const workspace =
      typeof rec.workspace === 'string' && rec.workspace !== '' ? rec.workspace : fallbackWs
    out.push({ id, title, workspace })
  }
  return out
}

/** Normalizes `catalog.audit` entries into `ITianshuActivityItem[]`. */
function normalizeActivity(raw: unknown, locale: string): readonly ITianshuActivityItem[] {
  if (!Array.isArray(raw)) return []
  const out: ITianshuActivityItem[] = []
  /** Cap rendered activity strip to 6 recent items. */
  const maxItems = Math.min(raw.length, 6)
  for (let i = 0; i < maxItems; i += 1) {
    const rec = raw[i] as Record<string, unknown>
    const action =
      typeof rec.action === 'string' ? rec.action : tConsole(locale, 'tenant.recentActivity')
    const actor = typeof rec.actor === 'string' ? rec.actor : ''
    const target = typeof rec.target === 'string' ? rec.target : ''
    const when = typeof rec.at === 'string' ? rec.at : ''
    out.push({
      id: typeof rec.id === 'string' ? rec.id : `act-${i}`,
      tone: i === 0 ? 'accent' : 'ok',
      title: target !== '' ? `${action} · ${target}` : action,
      when: actor !== '' && when !== '' ? `${actor} · ${when}` : actor || when || '—'
    })
  }
  return out
}

/** Prevents default submit and invokes `onCreateWorkspace`. */
function submitCreateWorkspace(
  event: FormEvent<HTMLFormElement>,
  onCreate?: () => void,
  onClose?: () => void
): void {
  event.preventDefault()
  onCreate?.()
  onClose?.()
}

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

/** Normative Tenant Home dashboard with stats strip, workspace/project cards, and activity timeline. */
export function ConsoleTenantHome(props: IConsoleTenantHomeProps) {
  /** Active UI locale. */
  const locale = props.locale === 'en' ? 'en' : 'zh'
  /** Active tenant id. */
  const tenant = props.tenant ?? ''
  /** Whether the inline workspace creation drawer is expanded. */
  const [creatingWorkspace, setCreatingWorkspace] = useState(false)
  /** Resolved human tenant name. */
  const tenantName = resolveTenantDisplayName(
    props.me,
    tenant,
    props.displayName ?? '',
    props.email ?? '',
    tConsole(locale, 'tenant.personalKind')
  )
  /** Normalized workspace list. */
  const workspaces = normalizeWorkspaces(props.workspaces)
  /** First workspace id if any. */
  const firstWs = workspaces[0]?.id ?? 'default'
  /** Normalized project list. */
  const projects = normalizeProjects(props.projects, firstWs)
  /** Normalized recent activity entries. */
  const activity = normalizeActivity(props.audit, locale)

  /** 4-column tabular stat strip items. */
  const stats: readonly ITianshuStatItem[] = [
    {
      id: 'workspaces',
      label: tConsole(locale, 'tenant.statWorkspaces'),
      value: workspaces.length,
      detail: tConsole(locale, 'nav.workspaces')
    },
    {
      id: 'projects',
      label: tConsole(locale, 'tenant.statProjects'),
      value: projects.length,
      detail: tConsole(locale, 'nav.projects')
    },
    {
      id: 'builds',
      label: tConsole(locale, 'tenant.statBuilds'),
      value: projects.length > 0 ? projects.length : 0,
      detail: tConsole(locale, 'nav.builds')
    },
    {
      id: 'activity',
      label: tConsole(locale, 'tenant.statActivity'),
      value: activity.length,
      detail: tConsole(locale, 'nav.audit')
    }
  ]

  /** Encoded tenant settings path. */
  const settingsPath = `/t/${encodeURIComponent(tenant)}/settings`

  return (
    <div
      {...(props.attrs as object)}
      style={{ ...props.style, display: 'grid', gap: 'var(--s8)' }}
      data-testid="console-tenant-home"
    >
      <TianshuPageHead
        title={tenantName}
        subtitle={tConsole(locale, 'tenant.homeSubtitle')}
        secondaryAction={
          <button type="button" className="ts-btn" onClick={() => navigateTo(settingsPath)}>
            {tConsole(locale, 'nav.tenantSettings')}
          </button>
        }
        primaryAction={
          <button
            type="button"
            className="ts-btn ts-btn-primary"
            data-testid="tenant-home-primary-btn"
            onClick={() => setCreatingWorkspace((open) => !open)}
          >
            {tConsole(locale, 'workspace.createBtn')}
          </button>
        }
      />

      {creatingWorkspace ? (
        <form
          className="ts-inline-form"
          data-testid="create-workspace-inline-form"
          onSubmit={(e) =>
            submitCreateWorkspace(e, props.onCreateWorkspace, () => setCreatingWorkspace(false))
          }
        >
          <div className="ts-inline-form-grid">
            <label className="ts-field">
              <span className="ts-label">{tConsole(locale, 'workspace.idPlaceholder')}</span>
              <input
                type="text"
                className="ts-input"
                placeholder={tConsole(locale, 'workspace.idPlaceholder')}
                value={props.newWorkspaceId ?? ''}
                onChange={(e) => props.onWorkspaceIdChange?.(e.target.value)}
              />
            </label>
            <label className="ts-field">
              <span className="ts-label">{tConsole(locale, 'workspace.titlePlaceholder')}</span>
              <input
                type="text"
                className="ts-input"
                placeholder={tConsole(locale, 'workspace.titlePlaceholder')}
                value={props.newWorkspaceTitle ?? ''}
                onChange={(e) => props.onWorkspaceTitleChange?.(e.target.value)}
              />
            </label>
          </div>
          <div style={{ display: 'flex', gap: 'var(--s2)', justifyContent: 'flex-end' }}>
            <button
              type="button"
              className="ts-btn ts-btn-ghost"
              onClick={() => setCreatingWorkspace(false)}
            >
              {tConsole(locale, 'delivery.cancel')}
            </button>
            <button type="submit" className="ts-btn ts-btn-primary">
              {tConsole(locale, 'workspace.createBtn')}
            </button>
          </div>
        </form>
      ) : null}

      <TianshuStatStrip items={stats} />

      <div className="ts-grid-2">
        <div style={{ display: 'grid', gap: 'var(--s4)' }}>
          <h2 className="ts-sec-title">
            {tConsole(locale, 'nav.workspaces')}{' '}
            <span className="ts-faint ts-num">{workspaces.length}</span>
          </h2>
          {workspaces.length === 0 ? (
            <div className="ts-panel" style={{ display: 'grid', gap: 'var(--s4)' }}>
              <p className="ts-muted" style={{ margin: 0 }}>
                {tConsole(locale, 'tenant.emptyWorkspaces')}
              </p>
              <div>
                <button type="button" className="ts-btn" onClick={() => setCreatingWorkspace(true)}>
                  {tConsole(locale, 'workspace.createBtn')}
                </button>
              </div>
            </div>
          ) : (
            <div className="ts-cards">
              {workspaces.map((ws) => {
                /** First project inside this workspace if available. */
                const wsProject = projects.find((p) => p.workspace === ws.id) ?? projects[0]
                /** Navigation target when clicking this workspace card. */
                const targetPath = `/t/${encodeURIComponent(tenant)}/w/${encodeURIComponent(ws.id)}/p/${encodeURIComponent(wsProject?.id ?? 'demo')}`
                return (
                  <TianshuProjectCard
                    key={ws.id}
                    title={ws.title}
                    slug={`${ws.id}`}
                    statusLabel={tConsole(locale, 'nav.workspaces')}
                    statusTone="ok"
                    rows={
                      wsProject !== undefined
                        ? [
                            {
                              id: wsProject.id,
                              tone: 'accent',
                              title: wsProject.title,
                              subtitle: `${ws.id}/${wsProject.id}`,
                              tag: 'dev'
                            }
                          ]
                        : [
                            {
                              id: `${ws.id}-empty`,
                              title: tConsole(locale, 'project.empty'),
                              tag: '—'
                            }
                          ]
                    }
                    footerLeft={`${projects.length} ${tConsole(locale, 'nav.projects')}`}
                    onClick={() => navigateTo(targetPath)}
                  />
                )
              })}
            </div>
          )}
        </div>

        <TianshuActivityTimeline
          title={tConsole(locale, 'tenant.recentActivity')}
          items={activity}
          emptyText={tConsole(locale, 'audit.empty')}
        />
      </div>
    </div>
  )
}
