/**
 * Normative Workspace Home view (`console-workspace-view`) for `/t/:tenant/w/:workspace`: displays
 * workspace title, single primary "New project" action opening a `TianshuDialog` matching the
 * reference "新建项目" screen (`TianshuFormField`, `TianshuPresetCards`, collapsed Advanced slug
 * disclosure, in-form `TianshuAlert`, hairline footer), and clickable project cards.
 */
import { useState, type FormEvent } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import {
  TianshuAlert,
  TianshuDialog,
  TianshuEmptyState,
  TianshuFormField,
  TianshuPageHead,
  TianshuPresetCards,
  TianshuProjectCard,
  type ITianshuPresetCard
} from '@migaia/part-plugin-shadcn'
import { navigateTo } from '../helpers/preferences.ts'
import { tConsole } from '../messages/console.ts'

/** Valid slug matcher for project identifiers. */
const SLUG_PATTERN = /^[a-z0-9][a-z0-9-]*$/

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

/** Builds selectable preset cards combining built-ins and tenant-defined presets. */
function buildPresetCards(raw: unknown, locale: string): readonly ITianshuPresetCard[] {
  const cards: ITianshuPresetCard[] = [
    {
      id: 'nova-zinc',
      title: tConsole(locale, 'preset.cardAdminTitle'),
      description: tConsole(locale, 'preset.cardAdminDesc')
    },
    {
      id: 'tianshu-default',
      title: tConsole(locale, 'preset.cardLandingTitle'),
      description: tConsole(locale, 'preset.cardLandingDesc')
    },
    {
      id: 'blank',
      title: tConsole(locale, 'preset.cardBlankTitle'),
      description: tConsole(locale, 'preset.cardBlankDesc')
    }
  ]
  const seen = new Set(cards.map((c) => c.id))
  if (Array.isArray(raw)) {
    for (const item of raw) {
      const rec = item as Record<string, unknown>
      const id = typeof rec.id === 'string' ? rec.id.trim() : ''
      if (id === '' || seen.has(id)) continue
      seen.add(id)
      const title = typeof rec.name === 'string' && rec.name.trim() !== '' ? rec.name.trim() : id
      cards.push({ id, title, description: id })
    }
  }
  return cards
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

/** Validates and submits the create-project dialog form. */
function submitProjectDialog(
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

/** Normative Workspace Home with reference Create Project dialog and clickable project cards. */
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
  /** Selectable preset cards. */
  const presetCards = buildPresetCards(props.presets, locale)
  /** Create-project dialog open state. */
  const [creating, setCreating] = useState(false)
  /** Whether the collapsed Advanced slug field is revealed. */
  const [advancedOpen, setAdvancedOpen] = useState(false)
  /** Whether the user manually customized the project slug under Advanced. */
  const [slugTouched, setSlugTouched] = useState(false)
  /** Dialog validation error shown in `TianshuAlert`. */
  const [formError, setFormError] = useState('')
  /** Active preset selection. */
  const selectedPreset = props.newProjectPreset || presetCards[0]?.id || 'nova-zinc'
  /** Encoded workspace route prefix. */
  const wPrefix = `/t/${encodeURIComponent(tenant)}/w/${encodeURIComponent(workspace)}`
  /** Derived preview slug displayed in the Advanced disclosure line. */
  const previewSlug =
    (props.newProjectId ?? '').trim() ||
    ((props.newProjectTitle ?? '').trim() !== ''
      ? deriveProjectSlug(props.newProjectTitle ?? '')
      : 'project')
  /** Whether the workspace has no projects yet. */
  const isEmpty = projects.length === 0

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
            className={creating || isEmpty ? 'ts-btn' : 'ts-btn ts-btn-primary'}
            data-testid="workspace-create-project-btn"
            onClick={() => {
              setFormError('')
              setAdvancedOpen(false)
              setCreating(true)
            }}
          >
            {tConsole(locale, 'project.newBtn')}
          </button>
        }
      />

      <div style={{ display: 'grid', gap: 'var(--s4)' }}>
        <h2 className="ts-sec-title">
          {tConsole(locale, 'nav.projects')}{' '}
          <span className="ts-faint ts-num">{projects.length}</span>
        </h2>
        {isEmpty ? (
          <TianshuEmptyState
            title={tConsole(locale, 'nav.projects')}
            description={tConsole(locale, 'workspace.emptyProjects')}
            primaryAction={
              <button
                type="button"
                className={creating ? 'ts-btn' : 'ts-btn ts-btn-primary'}
                onClick={() => {
                  setFormError('')
                  setAdvancedOpen(false)
                  setCreating(true)
                }}
              >
                {tConsole(locale, 'project.newBtn')}
              </button>
            }
          />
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

      <TianshuDialog
        open={creating}
        title={tConsole(locale, 'project.title')}
        description={tConsole(locale, 'dialog.createProjectDesc')}
        onClose={() => {
          setCreating(false)
          setFormError('')
        }}
        footer={
          <>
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
            <button
              type="submit"
              form="create-project-dialog-form"
              className="ts-btn ts-btn-primary"
              data-testid="create-project-submit-btn"
            >
              {tConsole(locale, 'project.createBtn')}
            </button>
          </>
        }
      >
        <form
          id="create-project-dialog-form"
          data-testid="create-project-dialog"
          style={{ display: 'grid', gap: 'var(--s5)' }}
          onSubmit={(e) =>
            submitProjectDialog(e, props, locale, setFormError, setCreating, setSlugTouched)
          }
        >
          <TianshuFormField label={tConsole(locale, 'project.nameLabel')}>
            <input
              type="text"
              className="ts-input"
              placeholder={tConsole(locale, 'dialog.projectNameExample')}
              value={props.newProjectTitle ?? ''}
              onChange={(e) => updateProjectTitle(e.target.value, slugTouched, props, setFormError)}
            />
          </TianshuFormField>

          <div className="ts-field">
            <span className="ts-label">{tConsole(locale, 'project.presetLabel')}</span>
            <TianshuPresetCards
              items={presetCards}
              value={selectedPreset}
              ariaLabel={tConsole(locale, 'project.presetLabel')}
              onChange={(id) => props.onProjectPresetChange?.(id)}
            />
          </div>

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
            <TianshuFormField label={tConsole(locale, 'project.slugLabel')}>
              <input
                type="text"
                className="ts-input ts-mono"
                placeholder="orders-app"
                value={props.newProjectId ?? ''}
                onChange={(e) => {
                  setSlugTouched(true)
                  setFormError('')
                  props.onProjectIdChange?.(e.target.value)
                }}
              />
            </TianshuFormField>
          ) : null}

          {formError !== '' ? (
            <div data-testid="create-project-error">
              <TianshuAlert lead={tConsole(locale, 'dialog.errorLead')} message={formError} />
            </div>
          ) : null}
        </form>
      </TianshuDialog>
    </div>
  )
}
