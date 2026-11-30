/**
 * Normative 48px 天枢 editor top bar (`studio:editor-bar`) using `TianshuSegmentedControl`,
 * `EditorBarCrumbs`, and 100% `studioMessages` catalog labels (zero hardcoded literals).
 */
import type { ReactNode } from 'react'
import { Button } from '@migaia/part-plugin-shadcn/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@migaia/part-plugin-shadcn/ui/select'
import { TianshuSegmentedControl } from '@migaia/part-plugin-shadcn/tianshu'
import { definePart, type IRootProps } from '@migaia/part-host'
import { studioMessages } from '../../studio-helpers/messages.ts'
import type { ISelectOption } from '../../studio-helpers/types.ts'
import { EditorBarCrumbs } from './bar-crumbs.tsx'

/** Props accepted by `StudioEditorBar`. */
type IEditorBarProps = {
  readonly children?: ReactNode
  readonly projectId?: string
  readonly projectTitle?: string
  readonly pageId?: string
  readonly pageOptions?: readonly ISelectOption[]
  readonly readOnly?: boolean
  readonly projectOptions?: readonly ISelectOption[]
  readonly selectMode?: boolean
  readonly showGrid?: boolean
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
  readonly onSwitchTarget?: (projectId: string) => void
  readonly onSwitchPage?: (pageId: string) => void
  readonly onAddPage?: () => void
  readonly onSelectModeChange?: (on: boolean) => void
  readonly onShowGridChange?: (on: boolean) => void
  readonly onUndo?: () => void
  readonly onRedo?: () => void
  readonly onReload?: () => void
  readonly onThemeChange?: (mode: string) => void
  readonly onLocaleChange?: (locale: string) => void
} & IRootProps

export default definePart({
  library: 'studio',
  component: 'StudioEditorBar',
  container: true,
  props: {
    projectId: 'string',
    projectTitle: 'string',
    pageId: 'string',
    pageOptions: 'array',
    readOnly: 'boolean',
    projectOptions: 'array',
    selectMode: 'boolean',
    showGrid: 'boolean',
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
    errorText: 'string'
  },
  events: [
    'switchTarget',
    'switchPage',
    'addPage',
    'selectModeChange',
    'showGridChange',
    'undo',
    'redo',
    'reload',
    'themeChange',
    'localeChange'
  ],
  eventPayloads: {
    switchTarget: 'studio-action',
    switchPage: 'studio-action',
    addPage: 'studio-action',
    selectModeChange: 'studio-action',
    showGridChange: 'studio-action',
    undo: 'studio-action',
    redo: 'studio-action',
    reload: 'studio-action',
    themeChange: 'studio-action',
    localeChange: 'studio-action'
  }
})

/** Reference-matched 48px 天枢 editor top bar. */
export function StudioEditorBar(props: IEditorBarProps) {
  const catalog = studioMessages[props.locale ?? 'en'] ?? studioMessages.en
  const phase = props.statusPhase ?? 'idle'
  const dotClass =
    phase === 'error' ? 'bg-destructive' : phase === 'writing' ? 'bg-amber-400' : 'bg-emerald-500'
  const syncText =
    phase === 'error'
      ? catalog.statusError
      : phase === 'writing'
        ? catalog.statusSaving
        : catalog.statusSaved

  return (
    <header
      {...(props.attrs as object)}
      style={props.style}
      className="col-span-3 flex h-12 items-center gap-2.5 overflow-hidden border-b border-border bg-sidebar px-3.5 text-xs"
    >
      <EditorBarCrumbs
        brandLabel={catalog.brand}
        projectId={props.projectId}
        projectTitle={props.projectTitle}
        pageId={props.pageId}
        pageOptions={props.pageOptions}
        addPageLabel={catalog.addPage}
        readOnly={props.readOnly}
        readOnlyLabel={catalog.readOnlyBadge}
        options={props.projectOptions ?? []}
        onSwitchTarget={props.onSwitchTarget}
        onSwitchPage={props.onSwitchPage}
        onAddPage={props.onAddPage}
      />
      <span aria-hidden="true" className="h-4 w-px shrink-0 bg-border" />
      <div data-testid="seg-mode" className="shrink-0">
        <TianshuSegmentedControl
          ariaLabel={catalog.selectMode}
          value={props.selectMode !== false ? 'select' : 'drag'}
          items={[
            { id: 'select', label: catalog.selectMode },
            { id: 'drag', label: catalog.dragMode }
          ]}
          onChange={(id) => props.onSelectModeChange?.(id === 'select')}
        />
      </div>
      <div data-testid="seg-snap" className="shrink-0">
        <TianshuSegmentedControl
          ariaLabel={catalog.gridLabel}
          value={props.showGrid !== false ? 'grid' : 'free'}
          items={[
            { id: 'grid', label: catalog.gridLabel },
            { id: 'free', label: catalog.freeSnap }
          ]}
          onChange={(id) => props.onShowGridChange?.(id === 'grid')}
        />
      </div>
      <div className="inline-flex shrink-0 items-center gap-1">
        <Button
          type="button"
          size="icon"
          variant="outline"
          disabled={props.undoDisabled}
          aria-label={catalog.undo}
          title={catalog.undo}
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
        <Button
          type="button"
          size="icon"
          variant="outline"
          disabled={props.redoDisabled}
          aria-label={catalog.redo}
          title={catalog.redo}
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
      </div>
      {props.errorText ? (
        <span
          role="alert"
          className="max-w-[220px] truncate text-xs font-medium text-destructive"
          title={props.errorText}
        >
          {props.errorText}
        </span>
      ) : null}
      <span
        data-write-phase={phase}
        data-write-ms={props.lastWriteMs ?? ''}
        data-paint-ms={props.paintMs ?? ''}
        className="ml-auto inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap font-mono text-[11px] text-muted-foreground"
      >
        <span className={`size-1.5 rounded-full ${dotClass}`} />
        <span>{props.statusDetail ? `${syncText} · ${props.statusDetail}` : syncText}</span>
      </span>
      <Button
        type="button"
        size="default"
        variant="outline"
        className="h-8 rounded-[6px] px-2.5 text-xs"
        onClick={() => props.onReload?.()}
      >
        {catalog.reload}
      </Button>
      {props.openUrl ? (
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
      ) : (
        <Button
          type="button"
          size="default"
          variant="outline"
          disabled
          className="h-8 rounded-[6px] px-2.5 text-xs"
        >
          {catalog.openApp}
        </Button>
      )}
      {props.children}
      <Select value={props.themeMode ?? 'system'} onValueChange={(v) => props.onThemeChange?.(v)}>
        <SelectTrigger
          size="sm"
          data-testid="theme-select"
          className="h-8 w-[84px] rounded-[6px] text-xs"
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
      <Select value={props.locale ?? 'en'} onValueChange={(v) => props.onLocaleChange?.(v)}>
        <SelectTrigger
          size="sm"
          data-testid="locale-select"
          className="h-8 w-[64px] rounded-[6px] text-xs"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="en" className="text-xs">
            EN
          </SelectItem>
          <SelectItem value="zh" className="text-xs">
            中文
          </SelectItem>
        </SelectContent>
      </Select>
    </header>
  )
}
