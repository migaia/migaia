/**
 * Normative 48px 天枢 editor top bar (`studio:editor-bar`) matching `tianshu-reference.html`:
 * brand mark, connected crumbs (`Project Title › Page`), unified 6px segmented controls for
 * Mode (Select/Drag) and Snap (8px/Free), Undo/Redo icon buttons, compact sync dot with latency
 * (no bordered box), secondary Preview button, and compact theme/locale/presets controls.
 */
import type { ReactNode } from 'react'
import { Badge } from '@migaia/part-plugin-shadcn/ui/badge'
import { Button } from '@migaia/part-plugin-shadcn/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@migaia/part-plugin-shadcn/ui/select'
import { TianshuMark, TianshuSegmentedControl } from '@migaia/part-plugin-shadcn/tianshu'
import { definePart, type IRootProps } from '@migaia/part-host'
import type { ISelectOption } from '../../types.ts'

/** Props accepted by `StudioEditorBar`. */
type IEditorBarProps = {
  readonly children?: ReactNode
  readonly projectId?: string
  readonly projectTitle?: string
  readonly pageId?: string
  readonly readOnly?: boolean
  readonly projectOptions?: readonly ISelectOption[]
  readonly selectMode?: boolean
  readonly showGrid?: boolean
  readonly undoDisabled?: boolean
  readonly redoDisabled?: boolean
  readonly openUrl?: string
  readonly themeMode?: string
  readonly themeOptions?: readonly ISelectOption[]
  readonly locale?: string
  readonly statusPhase?: string
  readonly statusDetail?: string
  readonly lastWriteMs?: number
  readonly paintMs?: number
  readonly errorText?: string
  readonly onSwitchTarget?: (projectId: string) => void
  readonly onSelectModeChange?: (on: boolean) => void
  readonly onShowGridChange?: (on: boolean) => void
  readonly onUndo?: () => void
  readonly onRedo?: () => void
  readonly onReload?: () => void
  readonly onThemeChange?: (mode: string) => void
  readonly onLocaleChange?: (locale: string) => void
  readonly onOpenPresets?: () => void
} & IRootProps

export default definePart({
  library: 'studio',
  component: 'StudioEditorBar',
  container: true,
  props: {
    projectId: 'string',
    projectTitle: 'string',
    pageId: 'string',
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
    'selectModeChange',
    'showGridChange',
    'undo',
    'redo',
    'reload',
    'themeChange',
    'localeChange',
    'openPresets'
  ],
  eventPayloads: {
    switchTarget: 'studio-action',
    selectModeChange: 'studio-action',
    showGridChange: 'studio-action',
    undo: 'studio-action',
    redo: 'studio-action',
    reload: 'studio-action',
    themeChange: 'studio-action',
    localeChange: 'studio-action',
    openPresets: 'studio-action'
  }
})

/** Reference-matched 48px 天枢 editor top bar. */
export function StudioEditorBar(props: IEditorBarProps) {
  /** Whether Chinese UI labels are active. */
  const zh = props.locale !== 'en'
  /** Active project options when multiple local projects exist. */
  const options = props.projectOptions ?? []
  /** Current sync status phase (`idle`, `writing`, `saved`, `error`). */
  const phase = props.statusPhase ?? 'idle'
  /** Sync status dot color token class. */
  const dotClass =
    phase === 'error'
      ? 'bg-destructive'
      : phase === 'writing'
        ? 'bg-amber-400'
        : 'bg-emerald-500'
  /** Compact sync status text without bordered box. */
  const syncText =
    phase === 'error'
      ? zh
        ? '写入失败'
        : 'Write error'
      : phase === 'writing'
        ? zh
          ? '同步中…'
          : 'Syncing…'
        : zh
          ? '已同步'
          : 'Synced'

  return (
    <header
      {...(props.attrs as object)}
      style={props.style}
      className="col-span-3 flex h-12 items-center gap-2.5 overflow-hidden border-b border-border bg-sidebar px-3.5 text-xs"
    >
      <TianshuMark size={18} />
      <span className="sr-only">{zh ? '天枢' : 'Tianshu'}</span>

      <nav aria-label={zh ? '路径' : 'Breadcrumb'} className="flex min-w-0 items-center gap-2">
        {options.length > 1 ? (
          <Select
            value={props.projectId ?? ''}
            onValueChange={(v) => props.onSwitchTarget?.(v)}
          >
            <SelectTrigger
              size="sm"
              data-testid="target-switch"
              className="h-8 max-w-[180px] rounded-[6px] border-border bg-card px-2 text-xs font-medium text-foreground"
            >
              <SelectValue>{props.projectTitle || props.projectId}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {options.map((opt) => (
                <SelectItem key={opt.value} value={opt.value} className="text-xs">
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : (
          <span
            data-testid="target-switch"
            className="max-w-[180px] truncate font-medium text-muted-foreground"
          >
            {props.projectTitle || props.projectId}
          </span>
        )}

        {props.pageId ? (
          <>
            <span aria-hidden="true" className="h-px w-4 shrink-0 bg-border" />
            <span className="inline-flex shrink-0 items-center gap-1.5 font-mono text-xs font-medium text-foreground">
              <span className="size-1.5 rounded-full bg-primary" />
              {props.pageId}
            </span>
          </>
        ) : null}

        {props.readOnly ? (
          <Badge variant="outline" data-testid="editor-readonly-badge" className="shrink-0 rounded-[6px] text-[10px]">
            {zh ? '只读 · Demo' : 'Read-only · Demo'}
          </Badge>
        ) : null}
      </nav>

      <span aria-hidden="true" className="h-4 w-px shrink-0 bg-border" />

      <div data-testid="seg-mode" className="shrink-0">
        <TianshuSegmentedControl
          ariaLabel={zh ? '交互模式' : 'Interaction mode'}
          value={props.selectMode !== false ? 'select' : 'drag'}
          items={[
            { id: 'select', label: zh ? '选择' : 'Select' },
            { id: 'drag', label: zh ? '拖放' : 'Drag' }
          ]}
          onChange={(id) => props.onSelectModeChange?.(id === 'select')}
        />
      </div>

      <div data-testid="seg-snap" className="shrink-0">
        <TianshuSegmentedControl
          ariaLabel={zh ? '网格吸附' : 'Grid snap'}
          value={props.showGrid !== false ? 'grid' : 'free'}
          items={[
            { id: 'grid', label: zh ? '8px 吸附' : '8px Snap' },
            { id: 'free', label: zh ? '自由' : 'Free' }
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
          aria-label={zh ? '撤销' : 'Undo'}
          title={zh ? '撤销' : 'Undo'}
          className="size-8 rounded-[6px]"
          onClick={() => props.onUndo?.()}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M9 14 4 9l5-5" />
            <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
          </svg>
        </Button>
        <Button
          type="button"
          size="icon"
          variant="outline"
          disabled={props.redoDisabled}
          aria-label={zh ? '重做' : 'Redo'}
          title={zh ? '重做' : 'Redo'}
          className="size-8 rounded-[6px]"
          onClick={() => props.onRedo?.()}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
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
        {zh ? '刷新' : 'Reload'}
      </Button>

      {props.openUrl ? (
        <Button
          asChild
          size="default"
          variant="outline"
          className="h-8 rounded-[6px] px-2.5 text-xs"
        >
          <a href={props.openUrl} target="_blank" rel="noreferrer">
            {zh ? '预览' : 'Preview'}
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
          {zh ? '预览' : 'Preview'}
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
