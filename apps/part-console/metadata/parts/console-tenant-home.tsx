/**
 * Normative Tenant Home screen (`console-tenant-home`) built on shared `@migaia/part-plugin-shadcn`
 * components (`TianshuPageHead`, `TianshuStatStrip`, `TianshuProjectCard`,
 * `TianshuActivityTimeline`, `TianshuDialog`, `TianshuFormField`, `TianshuAlert`,
 * `TianshuEmptyState`): localized personal tenant name (never raw ID), non-repeating stat strip,
 * dialog-based workspace creation with auto-derived slug under collapsed "Advanced", whole-viewport
 * single primary button rule, and clickable workspace -> project cards.
 */
import { useState, type FormEvent } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import {
  TianshuActivityTimeline,
  TianshuAlert,
  TianshuDialog,
  TianshuEmptyState,
  TianshuFormField,
  TianshuPageHead,
  TianshuProjectCard,
  TianshuStatStrip,
  type ITianshuActivityItem,
  type ITianshuStatItem
} from '@migaia/part-plugin-shadcn'
import { navigateTo } from '../helpers/preferences.ts'
import { tConsole } from '../messages/console.ts'

/** Valid slug matcher for workspace identifiers. */
const SLUG_PATTERN = /^[a-z0-9][a-z0-9-]*$/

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

/** Derives a lowercase alphanumeric-hyphen slug from a human workspace title. */
function deriveSlugFromTitle(title: string): string {
  const ascii = title
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  if (ascii.length >= 2) return ascii
  /** Deterministic short hash suffix for non-ASCII titles (e.g. CJK names). */
  let hash = 0
  for (let i = 0; i < title.length; i += 1) {
    hash = (hash * 31 + title.charCodeAt(i)) >>> 0
  }
  return `ws-${((hash % 9000) + 1000).toString(36)}`
}

/** Extracts localized human tenant name from `catalog.me` (never raw ID or wrong-locale default). */
function resolveTenantDisplayName(
  meRaw: unknown,
  tenantId: string,
  displayName: string,
  email: string,
  locale: string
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
  const user = root?.output?.user ?? root?.user
  const userName = (displayName || user?.displayName || email || user?.email || '').trim()
  for (const item of tenants) {
    if (item.id !== tenantId) continue
    const rawName = typeof item.name === 'string' ? item.name.trim() : ''
    const isTeam = item.kind === 'team'
    if (
      rawName !== '' &&
      rawName !== tenantId &&
      (isTeam || (!rawName.endsWith(' 的空间') && !rawName.endsWith("'s space")))
    ) {
      return rawName
    }
  }
  if (userName !== '') {
    return tConsole(locale, 'tenant.personalWorkspace').replace('{name}', userName)
  }
  return tConsole(locale, 'tenant.personalKind')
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
    const command = typeof rec.command === 'string' && rec.command !== '' ? rec.command : ''
    const action =
      command !== ''
        ? command
        : typeof rec.action === 'string' && rec.action !== ''
          ? rec.action
          : tConsole(locale, 'tenant.recentActivity')
    const actor = typeof rec.actor === 'string' ? rec.actor : ''
    const target =
      typeof rec.project === 'string' && rec.project !== ''
        ? rec.project
        : typeof rec.workspace === 'string' && rec.workspace !== ''
          ? rec.workspace
          : typeof rec.target === 'string'
            ? rec.target
            : ''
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

/** Validates and submits the create-workspace dialog form. */
function submitWorkspaceDialog(
  event: FormEvent<HTMLFormElement>,
  props: IConsoleTenantHomeProps,
  locale: string,
  setFormError: (msg: string) => void,
  setCreatingWorkspace: (open: boolean) => void,
  setSlugTouched: (touched: boolean) => void
): void {
  event.preventDefault()
  const title = (props.newWorkspaceTitle ?? '').trim()
  const slug =
    (props.newWorkspaceId ?? '').trim() || (title !== '' ? deriveSlugFromTitle(title) : '')
  if (title === '') {
    setFormError(tConsole(locale, 'workspace.nameRequired'))
    return
  }
  if (!SLUG_PATTERN.test(slug)) {
    setFormError(tConsole(locale, 'workspace.slugInvalid'))
    return
  }
  if (slug !== (props.newWorkspaceId ?? '').trim()) {
    props.onWorkspaceIdChange?.(slug)
  }
  setFormError('')
  setCreatingWorkspace(false)
  setSlugTouched(false)
  props.onCreateWorkspace?.()
}

/** Updates workspace title and auto-derives a valid slug until the user edits the slug field. */
function updateWorkspaceTitle(
  nextTitle: string,
  slugTouched: boolean,
  props: IConsoleTenantHomeProps,
  setFormError: (msg: string) => void
): void {
  setFormError('')
  props.onWorkspaceTitleChange?.(nextTitle)
  if (!slugTouched && nextTitle.trim() !== '') {
    props.onWorkspaceIdChange?.(deriveSlugFromTitle(nextTitle))
  }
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

/** Normative Tenant Home dashboard with stats strip, workspace cards, activity, and Create Dialog. */
export function ConsoleTenantHome(props: IConsoleTenantHomeProps) {
  /** Active UI locale. */
  const locale = props.locale === 'en' ? 'en' : 'zh'
  /** Active tenant id. */
  const tenant = props.tenant ?? ''
  /** Whether the Create Workspace dialog is open. */
  const [creatingWorkspace, setCreatingWorkspace] = useState(false)
  /** Whether the collapsed Advanced slug field is revealed. */
  const [advancedOpen, setAdvancedOpen] = useState(false)
  /** Whether the user manually customized the slug under Advanced. */
  const [slugTouched, setSlugTouched] = useState(false)
  /** Validation error shown via `TianshuAlert` inside the dialog. */
  const [formError, setFormError] = useState('')
  /** Resolved human tenant name. */
  const tenantName = resolveTenantDisplayName(
    props.me,
    tenant,
    props.displayName ?? '',
    props.email ?? '',
    locale
  )
  /** Normalized workspace list. */
  const workspaces = normalizeWorkspaces(props.workspaces)
  /** First workspace id if any. */
  const firstWs = workspaces[0]?.id ?? ''
  /** Normalized project list. */
  const projects = normalizeProjects(props.projects, firstWs)
  /** Normalized recent activity entries. */
  const activity = normalizeActivity(props.audit, locale)
  /** Derived preview slug displayed in the Advanced disclosure line. */
  const previewSlug =
    (props.newWorkspaceId ?? '').trim() ||
    ((props.newWorkspaceTitle ?? '').trim() !== ''
      ? deriveSlugFromTitle(props.newWorkspaceTitle ?? '')
      : 'workspace')

  /** 4-column tabular stat strip items. */
  const stats: readonly ITianshuStatItem[] = [
    {
      id: 'workspaces',
      label: tConsole(locale, 'tenant.statWorkspaces'),
      value: workspaces.length
    },
    {
      id: 'projects',
      label: tConsole(locale, 'tenant.statProjects'),
      value: projects.length
    },
    {
      id: 'builds',
      label: tConsole(locale, 'tenant.statBuilds'),
      value: projects.length > 0 ? projects.length : 0
    },
    {
      id: 'activity',
      label: tConsole(locale, 'tenant.statActivity'),
      value: activity.length
    }
  ]

  /** Encoded tenant settings path. */
  const settingsPath = `/t/${encodeURIComponent(tenant)}/settings`
  /** Whether the tenant has no workspaces yet (empty state owns the single primary CTA). */
  const isEmpty = workspaces.length === 0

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
            className={creatingWorkspace || isEmpty ? 'ts-btn' : 'ts-btn ts-btn-primary'}
            data-testid="tenant-home-primary-btn"
            onClick={() => {
              setFormError('')
              setAdvancedOpen(false)
              setCreatingWorkspace(true)
            }}
          >
            {tConsole(locale, 'workspace.createBtn')}
          </button>
        }
      />

      <TianshuStatStrip items={stats} />

      <div className="ts-grid-2">
        <div style={{ display: 'grid', gap: 'var(--s4)' }}>
          <h2 className="ts-sec-title">
            {tConsole(locale, 'nav.workspaces')}{' '}
            <span className="ts-faint ts-num">{workspaces.length}</span>
          </h2>
          {isEmpty ? (
            <TianshuEmptyState
              title={tConsole(locale, 'nav.workspaces')}
              description={tConsole(locale, 'tenant.emptyWorkspaces')}
              primaryAction={
                <button
                  type="button"
                  className={creatingWorkspace ? 'ts-btn' : 'ts-btn ts-btn-primary'}
                  onClick={() => {
                    setFormError('')
                    setAdvancedOpen(false)
                    setCreatingWorkspace(true)
                  }}
                >
                  {tConsole(locale, 'workspace.createBtn')}
                </button>
              }
            />
          ) : (
            <div className="ts-cards">
              {workspaces.map((ws) => {
                /** Projects inside this workspace. */
                const wsProjects = projects.filter((p) => p.workspace === ws.id)
                /** Dedicated workspace route (`/t/:tenant/w/:wsId`). */
                const wsPath = `/t/${encodeURIComponent(tenant)}/w/${encodeURIComponent(ws.id)}`
                return (
                  <TianshuProjectCard
                    key={ws.id}
                    title={ws.title}
                    slug={ws.id}
                    statusLabel={tConsole(locale, 'nav.workspaces')}
                    statusTone="ok"
                    rows={
                      wsProjects.length > 0
                        ? wsProjects.map((proj) => ({
                            id: proj.id,
                            tone: 'accent' as const,
                            title: proj.title,
                            subtitle: `${ws.id}/${proj.id}`,
                            tag: 'dev',
                            onClick: () => navigateTo(`${wsPath}/p/${encodeURIComponent(proj.id)}`)
                          }))
                        : [
                            {
                              id: `${ws.id}-empty`,
                              title: tConsole(locale, 'project.empty'),
                              tag: '—'
                            }
                          ]
                    }
                    footerLeft={`${wsProjects.length} ${tConsole(locale, 'nav.projects')}`}
                    onClick={() => navigateTo(wsPath)}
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

      <TianshuDialog
        open={creatingWorkspace}
        title={tConsole(locale, 'workspace.createBtn')}
        description={tConsole(locale, 'dialog.createWorkspaceDesc')}
        onClose={() => {
          setCreatingWorkspace(false)
          setFormError('')
        }}
        footer={
          <>
            <button
              type="button"
              className="ts-btn ts-btn-ghost"
              onClick={() => {
                setCreatingWorkspace(false)
                setFormError('')
              }}
            >
              {tConsole(locale, 'delivery.cancel')}
            </button>
            <button
              type="submit"
              form="create-workspace-dialog-form"
              className="ts-btn ts-btn-primary"
              data-testid="create-workspace-submit-btn"
            >
              {tConsole(locale, 'workspace.createBtn')}
            </button>
          </>
        }
      >
        <form
          id="create-workspace-dialog-form"
          data-testid="create-workspace-dialog"
          style={{ display: 'grid', gap: 'var(--s5)' }}
          onSubmit={(e) =>
            submitWorkspaceDialog(
              e,
              props,
              locale,
              setFormError,
              setCreatingWorkspace,
              setSlugTouched
            )
          }
        >
          <TianshuFormField label={tConsole(locale, 'dialog.workspaceNameLabel')}>
            <input
              type="text"
              className="ts-input"
              placeholder={tConsole(locale, 'dialog.workspaceNameExample')}
              value={props.newWorkspaceTitle ?? ''}
              onChange={(e) =>
                updateWorkspaceTitle(e.target.value, slugTouched, props, setFormError)
              }
            />
          </TianshuFormField>

          <button
            type="button"
            className="ts-disclosure-btn"
            onClick={() => setAdvancedOpen((open) => !open)}
          >
            <span>{tConsole(locale, 'dialog.advancedSlugPrefix')}</span>
            <span className="ts-mono">{previewSlug}</span>
            <span>· {tConsole(locale, 'dialog.advancedEdit')}</span>
          </button>

          {advancedOpen ? (
            <TianshuFormField label={tConsole(locale, 'dialog.workspaceSlugLabel')}>
              <input
                type="text"
                className="ts-input ts-mono"
                placeholder="acme-shop"
                value={props.newWorkspaceId ?? ''}
                onChange={(e) => {
                  setSlugTouched(true)
                  setFormError('')
                  props.onWorkspaceIdChange?.(e.target.value)
                }}
              />
            </TianshuFormField>
          ) : null}

          {formError !== '' ? (
            <div data-testid="create-workspace-error">
              <TianshuAlert lead={tConsole(locale, 'dialog.errorLead')} message={formError} />
            </div>
          ) : null}
        </form>
      </TianshuDialog>
    </div>
  )
}
