/**
 * Normative 48px 天枢 editor top bar (`studio:editor-bar`): crumbs, pages menu, mode, snap,
 * undo/redo, device width switcher, sync dot, preview, one primary Publish, and avatar menu holding
 * theme & language preferences. Every button carries a 300ms shadcn Tooltip.
 */
import { useState, type ReactNode } from 'react'
import { Button } from '@migaia/part-plugin-shadcn/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@migaia/part-plugin-shadcn/ui/select'
import { definePart, normalizeUiLocale, type IRootProps } from '@migaia/part-host'
import { studioMessages } from '../../studio-helpers/messages.ts'
import { StudioTip } from '../../studio-helpers/studio-tooltip.tsx'
import type { ISelectOption } from '../../studio-helpers/types.ts'
import { EditorBarCrumbs, type IAddPageRequest } from './bar-crumbs.tsx'
import { TooltipSegmentGroup } from './segment-group.tsx'

/** Supported canvas device frame widths (`desktop` = 1280, `tablet` = 768, `mobile` = 390). */
export type IStudioDeviceWidth = 'desktop' | 'tablet' | 'mobile'

/** Structured diagnostic item displayed inside the Editor problems popover. */
export type IStudioProblemItem = {
  readonly code?: string
  readonly message: string
  readonly nodeAddress?: string
}

/** Props accepted by `StudioEditorBar`. */
type IEditorBarProps = {
  readonly children?: ReactNode
  readonly projectId?: string
  readonly projectTitle?: string
  readonly pageId?: string
  readonly pageTitle?: string
  readonly pageOptions?: readonly ISelectOption[]
  readonly readOnly?: boolean
  readonly projectOptions?: readonly ISelectOption[]
  readonly selectMode?: boolean
  readonly showGrid?: boolean
  readonly deviceWidth?: IStudioDeviceWidth
  readonly undoDisabled?: boolean
  readonly redoDisabled?: boolean
  readonly openUrl?: string
  readonly themeMode?: string
  readonly themeOptions?: readonly ISelectOption[]
  readonly locale?: 'en' | 'zh'
  readonly statusPhase?: string
  readonly statusDetail?: string
  readonly lastWriteMs?: number
  readonly paintMs?: number
  readonly errorText?: string
  readonly problems?: readonly IStudioProblemItem[]
  readonly userName?: string
  readonly userEmail?: string
  readonly onSwitchTarget?: (projectId: string) => void
  readonly onSwitchPage?: (pageId: string) => void
  readonly onAddPage?: (detail?: IAddPageRequest) => void
  readonly onSelectModeChange?: (on: boolean) => void
  readonly onShowGridChange?: (on: boolean) => void
  readonly onDeviceWidthChange?: (width: IStudioDeviceWidth) => void
  readonly onUndo?: () => void
  readonly onRedo?: () => void
  readonly onReload?: () => void
  /** Opens the page settings panel for the page being edited. */
  readonly onPageSettings?: () => void
  readonly onPublish?: () => void
  readonly onThemeChange?: (mode: string) => void
  readonly onLocaleChange?: (locale: string) => void
  readonly onSelectProblem?: (detail: { readonly id: string; readonly scroll: boolean }) => void
  readonly onSignOut?: () => void
} & IRootProps

export default definePart({
  examples: [{ projectTitle: 'Orders Admin', pageId: 'home', selectMode: true, showGrid: true }],
  library: 'studio',
  component: 'StudioEditorBar',
  container: true,
  props: {
    projectId: 'string',
    projectTitle: 'string',
    pageId: 'string',
    pageTitle: 'string',
    pageOptions: 'array',
    readOnly: 'boolean',
    projectOptions: 'array',
    selectMode: 'boolean',
    showGrid: 'boolean',
    deviceWidth: 'string',
    undoDisabled: 'boolean',
    redoDisabled: 'boolean',
    openUrl: 'string',
    themeMode: 'string',
    themeOptions: 'array',
    locale: 'string',
    statusPhase: 'string',
    statusDetail: 'string',
    lastWriteMs: 'number',
    paintMs: 'number',
    errorText: 'string',
    problems: 'array',
    userName: 'string',
    userEmail: 'string'
  },
  events: [
    'switchTarget',
    'switchPage',
    'addPage',
    'selectModeChange',
    'showGridChange',
    'deviceWidthChange',
    'undo',
    'redo',
    'reload',
    'pageSettings',
    'publish',
    'themeChange',
    'localeChange',
    'selectProblem',
    'signOut'
  ],
  eventPayloads: {
    switchTarget: 'studio-action',
    switchPage: 'studio-action',
    addPage: 'studio-action',
    selectModeChange: 'studio-action',
    showGridChange: 'studio-action',
    deviceWidthChange: 'studio-action',
    undo: 'studio-action',
    redo: 'studio-action',
    reload: 'studio-action',
    pageSettings: 'studio-action',
    publish: 'studio-action',
    themeChange: 'studio-action',
    localeChange: 'studio-action',
    selectProblem: 'studio-action',
    signOut: 'studio-action'
  }
})

/** Normalizes structured problems or fallback raw error lines without regex language rewriting. */
function resolveProblems(
  items: readonly IStudioProblemItem[] | undefined,
  errorText: string | undefined
): readonly IStudioProblemItem[] {
  if (items && items.length > 0) return items
  if (!errorText || errorText.trim() === '') return []
  return errorText
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .map((message) => ({ message }))
}

/** Reference-matched 48px 天枢 editor top bar with tooltips, device width, Publish, and avatar menu. */
export function StudioEditorBar(props: IEditorBarProps) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [problemsOpen, setProblemsOpen] = useState(false)
  const catalog = studioMessages[normalizeUiLocale(props.locale)]
  const phase = props.statusPhase ?? 'idle'
  const problems = resolveProblems(props.problems, props.errorText)
  const dotClass =
    phase === 'error' || problems.length > 0
      ? 'bg-destructive'
      : phase === 'writing'
        ? 'bg-amber-400'
        : 'bg-emerald-500'
  const syncText =
    phase === 'error'
      ? catalog.statusError
      : phase === 'writing'
        ? catalog.statusSaving
        : catalog.statusSaved
  const activeWidth: IStudioDeviceWidth = props.deviceWidth ?? 'desktop'

  return (
    <header
      {...(props.attrs as object)}
      data-testid="editor-topbar"
      style={props.style}
      className="relative col-span-3 flex h-12 items-center gap-2 overflow-visible border-b border-border bg-sidebar px-3 text-xs"
    >
      <EditorBarCrumbs
        brandLabel={catalog.brand}
        projectId={props.projectId}
        projectTitle={props.projectTitle}
        pageId={props.pageId}
        pageTitle={props.pageTitle}
        pageOptions={props.pageOptions}
        addPageLabel={catalog.addPage}
        locale={props.locale}
        readOnly={props.readOnly}
        readOnlyLabel={catalog.readOnlyBadge}
        options={props.projectOptions ?? []}
        onSwitchTarget={props.onSwitchTarget}
        onSwitchPage={props.onSwitchPage}
        onAddPage={props.onAddPage}
      />
      <span aria-hidden="true" className="h-4 w-px shrink-0 bg-border" />
      <TooltipSegmentGroup
        testId="seg-mode"
        ariaLabel={catalog.selectMode}
        value={props.selectMode !== false ? 'select' : 'drag'}
        items={[
          {
            id: 'select',
            label: catalog.selectMode,
            tipName: catalog.selectMode,
            tipDescription: catalog.selectModeDesc,
            shortcut: 'V'
          },
          {
            id: 'drag',
            label: catalog.dragMode,
            tipName: catalog.dragMode,
            tipDescription: catalog.dragModeDesc,
            shortcut: 'H'
          }
        ]}
        onChange={(id) => props.onSelectModeChange?.(id === 'select')}
      />
      <TooltipSegmentGroup
        testId="seg-snap"
        ariaLabel={catalog.gridLabel}
        value={props.showGrid !== false ? 'grid' : 'free'}
        items={[
          {
            id: 'grid',
            label: catalog.gridLabel,
            tipName: catalog.gridSnapping,
            tipDescription: catalog.gridModeDesc,
            shortcut: 'G'
          },
          {
            id: 'free',
            label: catalog.freeSnap,
            tipName: catalog.freeSnap,
            tipDescription: catalog.freeModeDesc
          }
        ]}
        onChange={(id) => props.onShowGridChange?.(id === 'grid')}
      />
      <div className="inline-flex shrink-0 items-center gap-1">
        <StudioTip
          name={catalog.undo}
          description={catalog.undoDesc}
          shortcut="⌘Z"
          disabledReason={props.undoDisabled ? catalog.undoEmpty : undefined}
        >
          <Button
            type="button"
            size="icon"
            variant="outline"
            disabled={props.undoDisabled}
            aria-label={catalog.undo}
            className="size-8 rounded-[6px]"
            onClick={() => props.onUndo?.()}
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path d="M9 14 4 9l5-5" />
              <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
            </svg>
          </Button>
        </StudioTip>
        <StudioTip
          name={catalog.redo}
          description={catalog.redoDesc}
          shortcut="⇧⌘Z"
          disabledReason={props.redoDisabled ? catalog.redoEmpty : undefined}
        >
          <Button
            type="button"
            size="icon"
            variant="outline"
            disabled={props.redoDisabled}
            aria-label={catalog.redo}
            className="size-8 rounded-[6px]"
            onClick={() => props.onRedo?.()}
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path d="m15 14 5-5-5-5" />
              <path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13" />
            </svg>
          </Button>
        </StudioTip>
      </div>
      <TooltipSegmentGroup
        testId="seg-device-width"
        ariaLabel={catalog.deviceWidth}
        value={activeWidth}
        items={[
          {
            id: 'desktop',
            label: '1280',
            tipName: catalog.deviceDesktop,
            tipDescription: catalog.deviceDesktopDesc
          },
          {
            id: 'tablet',
            label: '768',
            tipName: catalog.deviceTablet,
            tipDescription: catalog.deviceTabletDesc
          },
          {
            id: 'mobile',
            label: '390',
            tipName: catalog.deviceMobile,
            tipDescription: catalog.deviceMobileDesc
          }
        ]}
        onChange={(id) => props.onDeviceWidthChange?.(id as IStudioDeviceWidth)}
      />
      {problems.length > 0 ? (
        <div className="relative ml-auto shrink-0">
          <StudioTip name={catalog.projectProblems} description={catalog.projectProblemsDesc}>
            <Button
              type="button"
              size="sm"
              variant="outline"
              data-testid="editor-problems-btn"
              aria-expanded={problemsOpen}
              className="h-7 rounded-[6px] border-destructive/40 px-2 text-xs text-destructive"
              onClick={() => setProblemsOpen((prev) => !prev)}
            >
              <span className="size-1.5 rounded-full bg-destructive" />
              <span>{`${problems.length} ${catalog.problemsUnit}`}</span>
            </Button>
          </StudioTip>
          {problemsOpen ? (
            <div
              role="alert"
              data-testid="editor-problems-popover"
              className="absolute right-0 top-9 z-50 flex w-80 flex-col gap-1.5 rounded-lg border border-border bg-popover p-3 text-xs text-popover-foreground shadow-lg"
            >
              <div className="font-semibold text-foreground">{catalog.projectProblems}</div>
              <ul className="flex max-h-48 flex-col gap-1 overflow-y-auto text-[11px] text-muted-foreground">
                {problems.map((item, idx) => (
                  <li key={`${idx}-${item.message}`} className="rounded bg-muted/50 px-2 py-1">
                    {item.nodeAddress ? (
                      <Button
                        type="button"
                        size="xs"
                        variant="ghost"
                        className="h-auto w-full justify-start whitespace-normal px-0 py-0 text-left text-[11px]"
                        onClick={() => {
                          props.onSelectProblem?.({ id: item.nodeAddress!, scroll: true })
                          setProblemsOpen(false)
                        }}
                      >
                        {item.message}
                      </Button>
                    ) : (
                      <span>{item.message}</span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : null}
      <StudioTip name={syncText} description={catalog.syncStatusDesc}>
        <span
          data-write-phase={phase}
          data-write-ms={props.lastWriteMs ?? ''}
          data-paint-ms={props.paintMs ?? ''}
          className={`${problems.length > 0 ? '' : 'ml-auto'} inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-xs text-muted-foreground`}
        >
          <span className={`size-1.5 rounded-full ${dotClass}`} />
          <span>{phase === 'error' && props.statusDetail ? props.statusDetail : syncText}</span>
        </span>
      </StudioTip>
      <StudioTip name={catalog.pageSettings} description={catalog.pageSettingsDesc}>
        <Button
          type="button"
          size="default"
          variant="outline"
          data-testid="editor-page-settings-btn"
          disabled={!props.pageId}
          className="h-8 rounded-[6px] px-2.5 text-xs"
          onClick={() => props.onPageSettings?.()}
        >
          {catalog.pageSettings}
        </Button>
      </StudioTip>
      <StudioTip name={catalog.reload} description={catalog.reloadDesc} shortcut="⌘R">
        <Button
          type="button"
          size="default"
          variant="outline"
          className="h-8 rounded-[6px] px-2.5 text-xs"
          onClick={() => props.onReload?.()}
        >
          {catalog.reload}
        </Button>
      </StudioTip>
      {props.openUrl ? (
        <StudioTip name={catalog.openApp} description={catalog.openAppDesc}>
          <Button
            asChild
            size="default"
            variant="outline"
            className="h-8 rounded-[6px] px-2.5 text-xs"
          >
            <a href={props.openUrl} target="_blank" rel="noreferrer">
              {catalog.openApp}
            </a>
          </Button>
        </StudioTip>
      ) : (
        <StudioTip
          name={catalog.openApp}
          description={catalog.openAppDesc}
          disabledReason={catalog.openAppUnavailable}
        >
          <Button
            type="button"
            size="default"
            variant="outline"
            disabled
            className="h-8 rounded-[6px] px-2.5 text-xs"
          >
            {catalog.openApp}
          </Button>
        </StudioTip>
      )}
      <StudioTip
        name={catalog.publish}
        description={catalog.publishDesc}
        disabledReason={props.readOnly ? catalog.publishReadOnlyReason : undefined}
      >
        <Button
          type="button"
          size="default"
          variant="default"
          disabled={props.readOnly}
          data-testid="editor-publish-btn"
          className="h-8 rounded-[6px] px-3 text-xs font-medium"
          onClick={() => (props.onPublish ?? props.onReload)?.()}
        >
          {catalog.publish}
        </Button>
      </StudioTip>
      {props.children}
      <div className="relative shrink-0">
        <StudioTip name={catalog.preferencesTitle} description={catalog.preferencesDesc}>
          <Button
            type="button"
            size="icon"
            variant="outline"
            data-testid="editor-avatar-menu"
            aria-label={catalog.accountPreferencesAria}
            aria-expanded={menuOpen}
            className="size-8 rounded-[6px] font-semibold"
            onClick={() => setMenuOpen((prev) => !prev)}
          >
            {(
              (props.userName || props.userEmail || props.projectTitle || catalog.brand)
                .trim()
                .slice(0, 1) || '?'
            ).toUpperCase()}
          </Button>
        </StudioTip>
        {menuOpen ? (
          <div
            data-testid="editor-avatar-popover"
            className="absolute right-0 top-10 z-50 flex w-60 flex-col gap-2 rounded-lg border border-border bg-popover p-2 text-xs text-popover-foreground shadow-lg"
          >
            {props.userName || props.userEmail ? (
              <>
                <div className="flex flex-col gap-0.5 px-2.5 py-2">
                  {props.userName ? (
                    <span
                      data-testid="editor-avatar-name"
                      className="truncate font-semibold text-foreground"
                    >
                      {props.userName}
                    </span>
                  ) : null}
                  {props.userEmail ? (
                    <span
                      data-testid="editor-avatar-email"
                      className="truncate text-[11px] text-muted-foreground"
                    >
                      {props.userEmail}
                    </span>
                  ) : null}
                </div>
                <div className="mx-2 h-px bg-border" />
              </>
            ) : null}
            <div className="flex flex-col gap-1 px-2 py-1">
              <span className="text-[11px] font-medium text-muted-foreground">
                {catalog.themeLabel}
              </span>
              <Select
                value={props.themeMode ?? 'system'}
                onValueChange={(v) => props.onThemeChange?.(v)}
              >
                <SelectTrigger
                  size="sm"
                  data-testid="theme-select"
                  className="h-8 w-full rounded-[6px] text-xs"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(props.themeOptions ?? []).map((opt) => (
                    <SelectItem key={opt.value} value={opt.value} className="text-xs">
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-1 px-2 py-1">
              <span className="text-[11px] font-medium text-muted-foreground">
                {catalog.languageLabel}
              </span>
              <Select
                value={normalizeUiLocale(props.locale)}
                onValueChange={(v) => props.onLocaleChange?.(v)}
              >
                <SelectTrigger
                  size="sm"
                  data-testid="locale-select"
                  className="h-8 w-full rounded-[6px] text-xs"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="en" className="text-xs">
                    English (EN)
                  </SelectItem>
                  <SelectItem value="zh" className="text-xs">
                    简体中文
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
            {props.onSignOut ? (
              <>
                <div className="mx-2 h-px bg-border" />
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  data-testid="editor-signout-btn"
                  className="h-8 w-full justify-start px-2.5 text-xs text-destructive hover:text-destructive"
                  onClick={() => {
                    setMenuOpen(false)
                    props.onSignOut?.()
                  }}
                >
                  {catalog.signOut}
                </Button>
              </>
            ) : null}
          </div>
        ) : null}
      </div>
    </header>
  )
}
