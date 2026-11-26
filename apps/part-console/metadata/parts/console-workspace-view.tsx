/**
 * Normative Workspace Home view (`console-workspace-view`) for `/t/:tenant/w/:workspace`: displays
 * workspace title, single primary "New project" action with preset choice and auto-derived slug
 * under collapsed "Advanced", and clickable project cards navigating to
 * `/t/:tenant/w/:workspace/p/:project`.
 */
import { useState, type FormEvent } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { TianshuPageHead, TianshuProjectCard } from '@migaia/part-plugin-shadcn'
import { navigateTo } from '../helpers/preferences.ts'
import { tConsole } from '../messages/console.ts'

/** Valid slug matcher for project identifiers. */
const SLUG_PATTERN = /^[a-z0-9][a-z0-9-]*$/

/** Built-in starter presets offered during project creation. */
const DEFAULT_PRESETS = ['nova-zinc', 'tianshu-default'] as const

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

/** Normalized project record. */
type IWorkspaceProject = {
  readonly id: string
  readonly title: string
  readonly preset?: string
}

/** Derives a lowercase alphanumeric-hyphen slug from a human project name. */
function deriveProjectSlug(title: string): string {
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
  return `proj-${((hash % 9000) + 1000).toString(36)}`
}

/** Resolves human workspace title from `catalog.workspaces`. */
function resolveWorkspaceTitle(raw: unknown, workspaceId: string): string {
  if (!Array.isArray(raw)) return workspaceId
  for (const item of raw) {
    const rec = item as Record<string, unknown>
    if (rec.id === workspaceId && typeof rec.title === 'string' && rec.title.trim() !== '') {
      return rec.title.trim()
    }
  }
  return workspaceId
}

/** Normalizes `catalog.projects` into workspace project cards. */
function parseWorkspaceProjects(raw: unknown): readonly IWorkspaceProject[] {
  if (!Array.isArray(raw)) return []
  const out: IWorkspaceProject[] = []
  for (const item of raw) {
    const rec = item as Record<string, unknown>
    const id = typeof rec.id === 'string' ? rec.id : ''
    if (id === '') continue
    const title = typeof rec.title === 'string' && rec.title.trim() !== '' ? rec.title.trim() : id
    const preset = typeof rec.preset === 'string' ? rec.preset : undefined
    out.push({ id, title, ...(preset !== undefined ? { preset } : {}) })
  }
  return out
}

/** Collects selectable preset IDs combining built-ins and tenant-defined presets. */
function collectPresetOptions(raw: unknown): readonly string[] {
  const seen = new Set<string>(DEFAULT_PRESETS)
  if (Array.isArray(raw)) {
    for (const item of raw) {
      const rec = item as Record<string, unknown>
      if (typeof rec.id === 'string' && rec.id.trim() !== '') seen.add(rec.id.trim())
    }
  }
  return [...seen]
}

/** Updates project title and auto-derives a valid slug until manually edited. */
function updateProjectTitle(
  nextTitle: string,
  slugTouched: boolean,
  props: IConsoleWorkspaceViewProps,
  setFormError: (msg: string) => void
): void {
  setFormError('')
  props.onProjectTitleChange?.(nextTitle)
  if (!slugTouched && nextTitle.trim() !== '') {
    props.onProjectIdChange?.(deriveProjectSlug(nextTitle))
  }
}

/** Validates and submits the inline create-project form. */
function submitInlineProject(
  event: FormEvent<HTMLFormElement>,
  props: IConsoleWorkspaceViewProps,
  locale: string,
  setFormError: (msg: string) => void,
  setCreating: (open: boolean) => void,
  setSlugTouched: (touched: boolean) => void
): void {
  event.preventDefault()
  const title = (props.newProjectTitle ?? '').trim()
  const slug = (props.newProjectId ?? '').trim() || (title !== '' ? deriveProjectSlug(title) : '')
  if (title === '') {
    setFormError(tConsole(locale, 'project.nameRequired'))
    return
  }
  if (!SLUG_PATTERN.test(slug)) {
    setFormError(tConsole(locale, 'project.errInvalidSlug'))
    return
  }
  if (slug !== (props.newProjectId ?? '').trim()) {
    props.onProjectIdChange?.(slug)
  }
  setFormError('')
  setCreating(false)
  setSlugTouched(false)
  props.onCreateProject?.()
}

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

/** Normative Workspace Home with preset-backed Create Project flow and clickable project cards. */
export function ConsoleWorkspaceView(props: IConsoleWorkspaceViewProps) {
  /** Active UI locale. */
  const locale = props.locale === 'en' ? 'en' : 'zh'
  /** Active route coordinates. */
  const tenant = props.tenant ?? ''
  const workspace = props.workspace ?? ''
  /** Human workspace title. */
  const workspaceTitle = resolveWorkspaceTitle(props.workspaces, workspace)
  /** Normalized workspace projects. */
  const projects = parseWorkspaceProjects(props.projects)
  /** Available preset options. */
  const presetOptions = collectPresetOptions(props.presets)
  /** Inline create-project form open state. */
  const [creating, setCreating] = useState(false)
  /** Whether the user manually customized the project slug under Advanced. */
  const [slugTouched, setSlugTouched] = useState(false)
  /** Inline validation error. */
  const [formError, setFormError] = useState('')
  /** Active preset selection. */
  const selectedPreset = props.newProjectPreset || presetOptions[0] || 'nova-zinc'
  /** Encoded workspace route prefix. */
  const wPrefix = `/t/${encodeURIComponent(tenant)}/w/${encodeURIComponent(workspace)}`

  return (
    <div
      {...(props.attrs as object)}
      style={{ ...props.style, display: 'grid', gap: 'var(--s8)' }}
      data-testid="console-workspace-view"
    >
      <TianshuPageHead
        title={workspaceTitle}
        subtitle={tConsole(locale, 'workspace.subtitle')}
        primaryAction={
          <button
            type="button"
            className={creating ? 'ts-btn' : 'ts-btn ts-btn-primary'}
            data-testid="workspace-create-project-btn"
            onClick={() => setCreating((open) => !open)}
          >
            {tConsole(locale, 'project.newBtn')}
          </button>
        }
      />

      {creating ? (
        <form
          className="ts-inline-form"
          data-testid="create-project-inline-form"
          onSubmit={(e) =>
            submitInlineProject(e, props, locale, setFormError, setCreating, setSlugTouched)
          }
        >
          <div className="ts-inline-form-grid">
            <label className="ts-field">
              <span className="ts-label">{tConsole(locale, 'project.nameLabel')}</span>
              <input
                type="text"
                className="ts-input"
                placeholder={tConsole(locale, 'project.titlePlaceholder')}
                value={props.newProjectTitle ?? ''}
                onChange={(e) =>
                  updateProjectTitle(e.target.value, slugTouched, props, setFormError)
                }
              />
            </label>
            <label className="ts-field">
              <span className="ts-label">{tConsole(locale, 'project.presetLabel')}</span>
              <select
                className="ts-input"
                value={selectedPreset}
                onChange={(e) => props.onProjectPresetChange?.(e.target.value)}
              >
                {presetOptions.map((preset) => (
                  <option key={preset} value={preset}>
                    {preset}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <details>
            <summary className="ts-muted" style={{ cursor: 'pointer', fontSize: '13px' }}>
              {tConsole(locale, 'project.advancedToggle')}
            </summary>
            <div style={{ marginTop: 'var(--s3)' }}>
              <label className="ts-field">
                <span className="ts-label">{tConsole(locale, 'project.slugLabel')}</span>
                <input
                  type="text"
                  className="ts-input"
                  placeholder={tConsole(locale, 'project.idPlaceholder')}
                  value={props.newProjectId ?? ''}
                  onChange={(e) => {
                    setSlugTouched(true)
                    setFormError('')
                    props.onProjectIdChange?.(e.target.value)
                  }}
                />
              </label>
            </div>
          </details>
          {formError !== '' ? (
            <div role="alert" style={{ color: 'var(--danger)', fontSize: '13px' }}>
              {formError}
            </div>
          ) : null}
          <div style={{ display: 'flex', gap: 'var(--s2)', justifyContent: 'flex-end' }}>
            <button
              type="button"
              className="ts-btn ts-btn-ghost"
              onClick={() => {
                setCreating(false)
                setFormError('')
              }}
            >
              {tConsole(locale, 'delivery.cancel')}
            </button>
            <button type="submit" className="ts-btn ts-btn-primary">
              {tConsole(locale, 'project.createBtn')}
            </button>
          </div>
        </form>
      ) : null}

      <div style={{ display: 'grid', gap: 'var(--s4)' }}>
        <h2 className="ts-sec-title">
          {tConsole(locale, 'nav.projects')}{' '}
          <span className="ts-faint ts-num">{projects.length}</span>
        </h2>
        {projects.length === 0 ? (
          <div className="ts-panel">
            <p className="ts-muted" style={{ margin: 0 }}>
              {tConsole(locale, 'workspace.emptyProjects')}
            </p>
          </div>
        ) : (
          <div className="ts-cards">
            {projects.map((proj) => {
              /** Project home path. */
              const pPath = `${wPrefix}/p/${encodeURIComponent(proj.id)}`
              return (
                <TianshuProjectCard
                  key={proj.id}
                  title={proj.title}
                  slug={`${workspace}/${proj.id}`}
                  statusLabel={proj.preset ?? 'dev'}
                  statusTone="ok"
                  rows={[
                    {
                      id: `${proj.id}-dev`,
                      tone: 'accent',
                      title: proj.title,
                      subtitle: `${workspace}/${proj.id}`,
                      tag: 'dev'
                    }
                  ]}
                  onClick={() => navigateTo(pPath)}
                />
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
