/**
 * Declared helper unit (`defineHelper`): Create Workspace, Create Project, and Copy Project
 * dialogs plus Project Home delivery pipeline builder, keeping all console parts under 150 lines.
 */
import { useRef, useState } from 'react'
import { defineHelper } from '@migaia/part-host'
import {
  TianshuDialog,
  TianshuFormField,
  TianshuPresetCards,
  type ITianshuPipelineStep,
  type ITianshuPresetCard
} from '@migaia/part-plugin-shadcn'
import { tConsole } from '../messages/console.ts'
import {
  deriveSlugFromTitle,
  submitProjectDialog,
  submitWorkspaceDialog
} from './home-views-data.ts'
import { navigateTo } from './preferences.ts'
import {
  deriveCopySlug,
  DISCLOSURE_BTN_STYLE,
  submitCopyProjectDialog,
  type IDeliveryBuild
} from './project-map-data.ts'

/** Builds real delivery pipeline steps with disabled tooltips when no builds exist. */
export function buildProjectPipelineSteps(opts: {
  readonly locale: string
  readonly project: string
  readonly pPrefix: string
  readonly devAppUrl: string
  readonly graphSummary: string
  readonly buildList: readonly IDeliveryBuild[]
}): readonly ITianshuPipelineStep[] {
  const { locale, project, pPrefix, devAppUrl, graphSummary, buildList } = opts
  const latestBuild = buildList[0]
  const prodBuild = buildList.find((b) => b.env === 'prod')
  const hasBuilds = buildList.length > 0
  const noBuildTip = tConsole(locale, 'builds.noBuildTooltip')
  return [
    { id: 'version', title: tConsole(locale, 'delivery.versionLabel'), subtitle: graphSummary, live: true, trailing: <span className="ts-mono">{project}</span> },
    {
      id: 'build',
      title: latestBuild?.id !== undefined ? `#${latestBuild.id.slice(0, 10)}` : tConsole(locale, 'delivery.noBuildsYet'),
      subtitle: latestBuild?.status ?? tConsole(locale, 'delivery.notBuiltYet'),
      live: hasBuilds,
      trailing: (
        <button type="button" className="ts-btn ts-btn-sm" disabled={!hasBuilds} title={hasBuilds ? undefined : noBuildTip} onClick={() => { if (hasBuilds && pPrefix !== '') navigateTo(`${pPrefix}/builds`) }}>
          {tConsole(locale, 'delivery.logsBtn')}
        </button>
      )
    },
    {
      id: 'dev',
      title: 'dev',
      subtitle: latestBuild?.id !== undefined ? tConsole(locale, 'delivery.pointingTo').replace('{build}', `#${latestBuild.id.slice(0, 8)}`) : tConsole(locale, 'delivery.notDeployed'),
      live: hasBuilds,
      trailing: hasBuilds && devAppUrl !== '' ? (
        <a href={devAppUrl} target="_blank" rel="noreferrer" className="ts-btn ts-btn-sm" data-testid="open-dev-app-link">{tConsole(locale, 'delivery.openDevApp')}</a>
      ) : (
        <button type="button" className="ts-btn ts-btn-sm" disabled={true} title={noBuildTip} data-testid="delivery-open-dev-disabled">{tConsole(locale, 'delivery.openDevApp')}</button>
      )
    },
    {
      id: 'prod',
      title: 'prod',
      subtitle: prodBuild?.id !== undefined ? tConsole(locale, 'delivery.pointingTo').replace('{build}', `#${prodBuild.id.slice(0, 8)}`) : tConsole(locale, 'delivery.notDeployed'),
      live: prodBuild !== undefined,
      trailing: (
        <button type="button" className="ts-btn ts-btn-sm ts-btn-ghost" disabled={!hasBuilds} title={hasBuilds ? undefined : noBuildTip} onClick={() => { if (hasBuilds && pPrefix !== '') navigateTo(`${pPrefix}/builds`) }}>
          {tConsole(locale, 'delivery.promoteProdBtn')}
        </button>
      )
    }
  ]
}

/** Copy Project modal dialog with inline red field validation and focus. */
export function CopyProjectDialog(props: {
  readonly open: boolean
  readonly locale: string
  readonly project: string
  readonly copyTargetTitle?: string
  readonly copyTargetProject?: string
  readonly onClose: () => void
  readonly onCopyTitleChange?: (v: string) => void
  readonly onCopyTargetChange?: (v: string) => void
  readonly onCopyProject?: () => void
}) {
  const [advancedOpen, setAdvancedOpen] = useState(false)
  const [titleError, setTitleError] = useState('')
  const [slugError, setSlugError] = useState('')
  const titleRef = useRef<HTMLInputElement | null>(null)
  const slugRef = useRef<HTMLInputElement | null>(null)
  const close = () => { setTitleError(''); setSlugError(''); props.onClose() }
  return (
    <TianshuDialog
      open={props.open}
      title={tConsole(props.locale, 'project.copyTitle')}
      description={tConsole(props.locale, 'dialog.copyProjectDesc')}
      onClose={close}
      footer={
        <>
          <button type="button" className="ts-btn ts-btn-ghost" onClick={close}>{tConsole(props.locale, 'delivery.cancel')}</button>
          <button type="submit" form="copy-project-dialog-form" className="ts-btn ts-btn-primary" data-testid="copy-project-submit-btn">{tConsole(props.locale, 'project.copySubmitBtn')}</button>
        </>
      }
    >
      <form
        id="copy-project-dialog-form"
        data-testid="copy-project-dialog"
        style={{ display: 'grid', gap: 'var(--s5)' }}
        onSubmit={(e) => submitCopyProjectDialog(e, { project: props.project, copyTargetTitle: props.copyTargetTitle, copyTargetProject: props.copyTargetProject, locale: props.locale, onCopyTargetChange: props.onCopyTargetChange, onCopyProject: props.onCopyProject, setCopyTitleError: setTitleError, setCopySlugError: setSlugError, setCopyAdvancedOpen: setAdvancedOpen, setCopying: (o) => { if (!o) props.onClose() }, titleInput: titleRef.current, slugInput: slugRef.current })}
      >
        <TianshuFormField label={tConsole(props.locale, 'project.copyTitleLabel')} htmlFor="copy-proj-title" error={titleError || undefined} errorId="copy-proj-title-error">
          <input ref={titleRef} id="copy-proj-title" type="text" className="ts-input" placeholder={tConsole(props.locale, 'dialog.copyTitleExample')} value={props.copyTargetTitle ?? ''} aria-invalid={titleError !== '' ? 'true' : undefined} aria-describedby={titleError !== '' ? 'copy-proj-title-error' : undefined} onChange={(e) => { setTitleError(''); props.onCopyTitleChange?.(e.target.value); props.onCopyTargetChange?.(deriveCopySlug(e.target.value, props.project)) }} />
        </TianshuFormField>
        <button type="button" style={DISCLOSURE_BTN_STYLE} className="ts-disclosure-btn" onClick={() => setAdvancedOpen((o) => !o)}>
          <span>{tConsole(props.locale, 'dialog.advancedSlugPrefix')}</span>
          <span className="ts-mono">{(props.copyTargetProject ?? '').trim() || deriveCopySlug(props.copyTargetTitle ?? '', props.project)}</span>
          <span>· {tConsole(props.locale, 'dialog.advancedEdit')}</span>
        </button>
        {advancedOpen ? (
          <TianshuFormField label={tConsole(props.locale, 'project.copySlugLabel')} htmlFor="copy-proj-slug" error={slugError || undefined} errorId="copy-proj-slug-error">
            <input ref={slugRef} id="copy-proj-slug" type="text" className="ts-input ts-mono" placeholder={tConsole(props.locale, 'dialog.copySlugExample')} value={props.copyTargetProject ?? ''} aria-invalid={slugError !== '' ? 'true' : undefined} aria-describedby={slugError !== '' ? 'copy-proj-slug-error' : undefined} onChange={(e) => { setSlugError(''); props.onCopyTargetChange?.(e.target.value) }} />
          </TianshuFormField>
        ) : null}
      </form>
    </TianshuDialog>
  )
}

/** Create Workspace modal dialog with inline red field validation and focus. */
export function CreateWorkspaceDialog(props: {
  readonly open: boolean
  readonly locale: string
  readonly title?: string
  readonly slug?: string
  readonly onClose: () => void
  readonly onTitleChange?: (v: string) => void
  readonly onSlugChange?: (v: string) => void
  readonly onCreate?: () => void
}) {
  const [advancedOpen, setAdvancedOpen] = useState(false)
  const [slugTouched, setSlugTouched] = useState(false)
  const [nameError, setNameError] = useState('')
  const [slugError, setSlugError] = useState('')
  const nameRef = useRef<HTMLInputElement | null>(null)
  const slugRef = useRef<HTMLInputElement | null>(null)
  const close = () => { setNameError(''); setSlugError(''); setAdvancedOpen(false); props.onClose() }
  const previewSlug = (props.slug ?? '').trim() || ((props.title ?? '').trim() !== '' ? deriveSlugFromTitle(props.title ?? '', 'ws') : 'workspace')
  return (
    <TianshuDialog
      open={props.open}
      title={tConsole(props.locale, 'workspace.createBtn')}
      description={tConsole(props.locale, 'dialog.createWorkspaceDesc')}
      onClose={close}
      footer={
        <>
          <button type="button" className="ts-btn ts-btn-ghost" onClick={close}>{tConsole(props.locale, 'delivery.cancel')}</button>
          <button type="submit" form="create-workspace-dialog-form" className="ts-btn ts-btn-primary" data-testid="create-workspace-submit-btn">{tConsole(props.locale, 'workspace.createBtn')}</button>
        </>
      }
    >
      <form id="create-workspace-dialog-form" data-testid="create-workspace-dialog" style={{ display: 'grid', gap: 'var(--s5)' }} onSubmit={(e) => submitWorkspaceDialog(e, { title: props.title, slug: props.slug, locale: props.locale, onSlugChange: props.onSlugChange, onCreate: props.onCreate, setNameError, setSlugError, setAdvancedOpen, setOpen: (o) => { if (!o) props.onClose() }, setSlugTouched, nameInput: nameRef.current, slugInput: slugRef.current })}>
        <TianshuFormField label={tConsole(props.locale, 'dialog.workspaceNameLabel')} htmlFor="create-ws-name" error={nameError || undefined} errorId="create-ws-name-error">
          <input ref={nameRef} id="create-ws-name" type="text" className="ts-input" placeholder={tConsole(props.locale, 'dialog.workspaceNameExample')} value={props.title ?? ''} aria-invalid={nameError !== '' ? 'true' : undefined} aria-describedby={nameError !== '' ? 'create-ws-name-error' : undefined} onChange={(e) => { setNameError(''); props.onTitleChange?.(e.target.value); if (!slugTouched && e.target.value.trim() !== '') props.onSlugChange?.(deriveSlugFromTitle(e.target.value, 'ws')) }} />
        </TianshuFormField>
        <button type="button" style={DISCLOSURE_BTN_STYLE} className="ts-disclosure-btn" onClick={() => setAdvancedOpen((o) => !o)}>
          <span>{tConsole(props.locale, 'dialog.advancedSlugPrefix')}</span>
          <span className="ts-mono">{previewSlug}</span>
          <span>· {tConsole(props.locale, 'dialog.advancedEdit')}</span>
        </button>
        {advancedOpen ? (
          <TianshuFormField label={tConsole(props.locale, 'dialog.workspaceSlugLabel')} htmlFor="create-ws-slug" error={slugError || undefined} errorId="create-ws-slug-error">
            <input ref={slugRef} id="create-ws-slug" type="text" className="ts-input ts-mono" placeholder={tConsole(props.locale, 'dialog.workspaceSlugExample')} value={props.slug ?? ''} aria-invalid={slugError !== '' ? 'true' : undefined} aria-describedby={slugError !== '' ? 'create-ws-slug-error' : undefined} onChange={(e) => { setSlugTouched(true); setSlugError(''); props.onSlugChange?.(e.target.value) }} />
          </TianshuFormField>
        ) : null}
      </form>
    </TianshuDialog>
  )
}

/** Create Project modal dialog with preset cards and inline red field validation. */
export function CreateProjectDialog(props: {
  readonly open: boolean
  readonly locale: string
  readonly title?: string
  readonly slug?: string
  readonly presetCards: readonly ITianshuPresetCard[]
  readonly selectedPreset: string
  readonly onClose: () => void
  readonly onTitleChange?: (v: string) => void
  readonly onSlugChange?: (v: string) => void
  readonly onPresetChange?: (v: string) => void
  readonly onCreate?: () => void
}) {
  const [advancedOpen, setAdvancedOpen] = useState(false)
  const [slugTouched, setSlugTouched] = useState(false)
  const [nameError, setNameError] = useState('')
  const [slugError, setSlugError] = useState('')
  const nameRef = useRef<HTMLInputElement | null>(null)
  const slugRef = useRef<HTMLInputElement | null>(null)
  const close = () => { setNameError(''); setSlugError(''); setAdvancedOpen(false); props.onClose() }
  const previewSlug = (props.slug ?? '').trim() || ((props.title ?? '').trim() !== '' ? deriveSlugFromTitle(props.title ?? '', 'proj') : 'project')
  return (
    <TianshuDialog
      open={props.open}
      title={tConsole(props.locale, 'project.title')}
      description={tConsole(props.locale, 'dialog.createProjectDesc')}
      onClose={close}
      footer={
        <>
          <button type="button" className="ts-btn ts-btn-ghost" onClick={close}>{tConsole(props.locale, 'delivery.cancel')}</button>
          <button type="submit" form="create-project-dialog-form" className="ts-btn ts-btn-primary" data-testid="create-project-submit-btn">{tConsole(props.locale, 'project.createBtn')}</button>
        </>
      }
    >
      <form id="create-project-dialog-form" data-testid="create-project-dialog" style={{ display: 'grid', gap: 'var(--s5)' }} onSubmit={(e) => submitProjectDialog(e, { title: props.title, slug: props.slug, locale: props.locale, onSlugChange: props.onSlugChange, onCreate: props.onCreate, setNameError, setSlugError, setAdvancedOpen, setOpen: (o) => { if (!o) props.onClose() }, setSlugTouched, nameInput: nameRef.current, slugInput: slugRef.current })}>
        <TianshuFormField label={tConsole(props.locale, 'project.nameLabel')} htmlFor="create-proj-name" error={nameError || undefined} errorId="create-proj-name-error">
          <input ref={nameRef} id="create-proj-name" type="text" className="ts-input" placeholder={tConsole(props.locale, 'dialog.projectNameExample')} value={props.title ?? ''} aria-invalid={nameError !== '' ? 'true' : undefined} aria-describedby={nameError !== '' ? 'create-proj-name-error' : undefined} onChange={(e) => { setNameError(''); props.onTitleChange?.(e.target.value); if (!slugTouched && e.target.value.trim() !== '') props.onSlugChange?.(deriveSlugFromTitle(e.target.value, 'proj')) }} />
        </TianshuFormField>
        <div className="ts-field">
          <span className="ts-label">{tConsole(props.locale, 'project.presetLabel')}</span>
          <TianshuPresetCards items={props.presetCards} value={props.selectedPreset} ariaLabel={tConsole(props.locale, 'project.presetLabel')} onChange={(id) => props.onPresetChange?.(id)} />
        </div>
        <button type="button" style={DISCLOSURE_BTN_STYLE} className="ts-disclosure-btn" onClick={() => setAdvancedOpen((o) => !o)}>
          <span>{tConsole(props.locale, 'dialog.advancedSlugPrefix')}</span>
          <span className="ts-mono">{previewSlug}</span>
          <span>· {tConsole(props.locale, 'dialog.advancedEdit')}</span>
        </button>
        {advancedOpen ? (
          <TianshuFormField label={tConsole(props.locale, 'project.slugLabel')} htmlFor="create-proj-slug" error={slugError || undefined} errorId="create-proj-slug-error">
            <input ref={slugRef} id="create-proj-slug" type="text" className="ts-input ts-mono" placeholder={tConsole(props.locale, 'dialog.projectSlugExample')} value={props.slug ?? ''} aria-invalid={slugError !== '' ? 'true' : undefined} aria-describedby={slugError !== '' ? 'create-proj-slug-error' : undefined} onChange={(e) => { setSlugTouched(true); setSlugError(''); props.onSlugChange?.(e.target.value) }} />
          </TianshuFormField>
        ) : null}
      </form>
    </TianshuDialog>
  )
}

export default defineHelper({})
