/**
 * Normative Tenant Home screen (`console-tenant-home`) built on shared `@migaia/part-plugin-shadcn`
 * components (`TianshuPageHead`, `TianshuStatStrip`, `TianshuProjectCard`,
 * `TianshuActivityTimeline`, `TianshuDialog`, `TianshuFormField`, `TianshuEmptyState`):
 * localized personal tenant name, Demo exploration entry in empty state, localized Recent Activity
 * sentences + relative times (zero raw command names or ISO strings), dialog-based workspace
 * creation with red inline field validation (`aria-invalid` + `aria-describedby` + focus), and
 * clickable workspace -> project cards.
 */
import { useRef, useState, type FormEvent } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import {
  TianshuActivityTimeline,
  TianshuDialog,
  TianshuEmptyState,
  TianshuFormField,
  TianshuPageHead,
  TianshuProjectCard,
  TianshuStatStrip,
  type ITianshuActivityItem,
  type ITianshuStatItem
} from '@migaia/part-plugin-shadcn'
import { formatAuditSentence, formatRelativeTime } from '../helpers/format.ts'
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
  let hash = 0
  for (let i = 0; i < title.length; i += 1) {
    hash = (hash * 31 + title.charCodeAt(i)) >>> 0
  }
  return `ws-${((hash % 9000) + 1000).toString(36)}`
}

/** Extracts localized human tenant name and optional Demo tenant id from `catalog.me`. */
function parseTenantContext(
  meRaw: unknown,
  tenantId: string,
  displayName: string,
  email: string,
  locale: string
): { readonly tenantName: string; readonly demoTenantId: string } {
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
  const tenants = root?.output?.tenants ?? root?.tenants ?? []
  const user = root?.output?.user ?? root?.user
  const userName = (displayName || user?.displayName || email || user?.email || '').trim()
  let demoTenantId = ''
  let resolvedName = ''
  for (const item of tenants) {
    const id = typeof item.id === 'string' ? item.id : ''
    const rawName = typeof item.name === 'string' ? item.name.trim() : ''
    if (rawName === 'Demo' || id === 'demo') demoTenantId = id
    if (id !== tenantId) continue
    if (rawName === 'Demo' || id === 'demo') {
      resolvedName = tConsole(locale, 'tenant.demoLabel')
      continue
    }
    const isTeam = item.kind === 'team'
    if (
      rawName !== '' &&
      rawName !== tenantId &&
      (isTeam || (!rawName.endsWith(' 的空间') && !rawName.endsWith("'s space")))
    ) {
      resolvedName = rawName
    }
  }
  if (resolvedName === '') {
    resolvedName =
      userName !== ''
        ? tConsole(locale, 'tenant.personalWorkspace').replace('{name}', userName)
        : tConsole(locale, 'tenant.personalKind')
  }
  return { tenantName: resolvedName, demoTenantId }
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

/** Normalizes `catalog.audit` entries into localized `ITianshuActivityItem[]` (zero raw cmd/ISO). */
function normalizeActivity(raw: unknown, locale: string): readonly ITianshuActivityItem[] {
  if (!Array.isArray(raw)) return []
  const out: ITianshuActivityItem[] = []
  const maxItems = Math.min(raw.length, 6)
  for (let i = 0; i < maxItems; i += 1) {
    const rec = raw[i] as Record<string, unknown>
    const sentence = formatAuditSentence(
      {
        command: typeof rec.command === 'string' ? rec.command : undefined,
        action: typeof rec.action === 'string' ? rec.action : undefined,
        actor: typeof rec.actor === 'string' ? rec.actor : undefined,
        project: typeof rec.project === 'string' ? rec.project : undefined,
        workspace: typeof rec.workspace === 'string' ? rec.workspace : undefined,
        target: typeof rec.target === 'string' ? rec.target : undefined
      },
      locale
    )
    const rel = formatRelativeTime(
      typeof rec.at === 'string' || typeof rec.at === 'number' ? rec.at : undefined,
      locale
    )
    out.push({
      id: typeof rec.id === 'string' ? rec.id : `act-${i}`,
      tone: i === 0 ? 'accent' : 'ok',
      title: <span title={rel.absolute || undefined}>{sentence}</span>,
      when: rel.relative
    })
  }
  return out
}

/** Validates and submits the create-workspace dialog with inline red field errors + focus. */
function submitWorkspaceDialog(
  event: FormEvent<HTMLFormElement>,
  props: IConsoleTenantHomeProps,
  locale: string,
  setNameError: (msg: string) => void,
  setSlugError: (msg: string) => void,
  setAdvancedOpen: (open: boolean) => void,
  setCreatingWorkspace: (open: boolean) => void,
  setSlugTouched: (touched: boolean) => void,
  nameInput: HTMLInputElement | null,
  slugInput: HTMLInputElement | null
): void {
  event.preventDefault()
  const title = (props.newWorkspaceTitle ?? '').trim()
  const slug =
    (props.newWorkspaceId ?? '').trim() || (title !== '' ? deriveSlugFromTitle(title) : '')
  if (title === '') {
    setNameError(tConsole(locale, 'workspace.nameRequired'))
    setSlugError('')
    nameInput?.focus()
    return
  }
  if (!SLUG_PATTERN.test(slug)) {
    setNameError('')
    setSlugError(tConsole(locale, 'workspace.slugInvalid'))
    setAdvancedOpen(true)
    slugInput?.focus()
    return
  }
  if (slug !== (props.newWorkspaceId ?? '').trim()) {
    props.onWorkspaceIdChange?.(slug)
  }
  setNameError('')
  setSlugError('')
  setCreatingWorkspace(false)
  setSlugTouched(false)
  props.onCreateWorkspace?.()
}

/** Updates workspace title and auto-derives a valid slug until the user edits the slug field. */
function updateWorkspaceTitle(
  nextTitle: string,
  slugTouched: boolean,
  props: IConsoleTenantHomeProps,
  setNameError: (msg: string) => void
): void {
  setNameError('')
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
  /** Inline field validation error for workspace name. */
  const [nameError, setNameError] = useState('')
  /** Inline field validation error for workspace slug. */
  const [slugError, setSlugError] = useState('')
  /** Input refs for focusing the first invalid field. */
  const nameInputRef = useRef<HTMLInputElement | null>(null)
  const slugInputRef = useRef<HTMLInputElement | null>(null)
  /** Resolved tenant name and optional Demo tenant id. */
  const { tenantName, demoTenantId } = parseTenantContext(
    props.me,
    tenant,
    props.displayName ?? '',
    props.email ?? '',
    locale
  )
  const workspaces = normalizeWorkspaces(props.workspaces)
  const firstWs = workspaces[0]?.id ?? ''
  const projects = normalizeProjects(props.projects, firstWs)
  const activity = normalizeActivity(props.audit, locale)
  const previewSlug =
    (props.newWorkspaceId ?? '').trim() ||
    ((props.newWorkspaceTitle ?? '').trim() !== ''
      ? deriveSlugFromTitle(props.newWorkspaceTitle ?? '')
      : 'workspace')

  const stats: readonly ITianshuStatItem[] = [
    { id: 'workspaces', label: tConsole(locale, 'tenant.statWorkspaces'), value: workspaces.length },
    { id: 'projects', label: tConsole(locale, 'tenant.statProjects'), value: projects.length },
    {
      id: 'builds',
      label: tConsole(locale, 'tenant.statBuilds'),
      value: projects.length > 0 ? projects.length : 0
    },
    { id: 'activity', label: tConsole(locale, 'tenant.statActivity'), value: activity.length }
  ]

  const settingsPath = `/t/${encodeURIComponent(tenant)}/settings`
  const isEmpty = workspaces.length === 0
  const showExploreDemo = isEmpty && demoTenantId !== '' && demoTenantId !== tenant

  return (
    <div
      {...(props.attrs as object)}
      style={{ ...props.style, display: 'grid', gap: 'var(--s6)' }}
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
              setNameError('')
              setSlugError('')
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
                <div style={{ display: 'flex', gap: 'var(--s2)', justifyContent: 'center' }}>
                  {showExploreDemo ? (
                    <button
                      type="button"
                      className="ts-btn"
                      data-testid="explore-demo-btn"
                      onClick={() => navigateTo(`/t/${encodeURIComponent(demoTenantId)}`)}
                    >
                      {tConsole(locale, 'tenant.exploreDemoBtn')}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className={creatingWorkspace ? 'ts-btn' : 'ts-btn ts-btn-primary'}
                    onClick={() => {
                      setNameError('')
                      setSlugError('')
                      setAdvancedOpen(false)
                      setCreatingWorkspace(true)
                    }}
                  >
                    {tConsole(locale, 'workspace.createBtn')}
                  </button>
                </div>
              }
            />
          ) : (
            <div className="ts-cards">
              {workspaces.map((ws) => {
                const wsProjects = projects.filter((p) => p.workspace === ws.id)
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
          setNameError('')
          setSlugError('')
        }}
        footer={
          <>
            <button
              type="button"
              className="ts-btn ts-btn-ghost"
              onClick={() => {
                setCreatingWorkspace(false)
                setNameError('')
                setSlugError('')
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
              setNameError,
              setSlugError,
              setAdvancedOpen,
              setCreatingWorkspace,
              setSlugTouched,
              nameInputRef.current,
              slugInputRef.current
            )
          }
        >
          <TianshuFormField
            label={tConsole(locale, 'dialog.workspaceNameLabel')}
            htmlFor="create-ws-name"
            error={nameError || undefined}
            errorId="create-ws-name-error"
          >
            <input
              ref={nameInputRef}
              id="create-ws-name"
              type="text"
              className="ts-input"
              placeholder={tConsole(locale, 'dialog.workspaceNameExample')}
              value={props.newWorkspaceTitle ?? ''}
              aria-invalid={nameError !== '' ? 'true' : undefined}
              aria-describedby={nameError !== '' ? 'create-ws-name-error' : undefined}
              onChange={(e) =>
                updateWorkspaceTitle(e.target.value, slugTouched, props, setNameError)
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
            <TianshuFormField
              label={tConsole(locale, 'dialog.workspaceSlugLabel')}
              htmlFor="create-ws-slug"
              error={slugError || undefined}
              errorId="create-ws-slug-error"
            >
              <input
                ref={slugInputRef}
                id="create-ws-slug"
                type="text"
                className="ts-input ts-mono"
                placeholder="acme-shop"
                value={props.newWorkspaceId ?? ''}
                aria-invalid={slugError !== '' ? 'true' : undefined}
                aria-describedby={slugError !== '' ? 'create-ws-slug-error' : undefined}
                onChange={(e) => {
                  setSlugTouched(true)
                  setSlugError('')
                  props.onWorkspaceIdChange?.(e.target.value)
                }}
              />
            </TianshuFormField>
          ) : null}
        </form>
      </TianshuDialog>
    </div>
  )
}
