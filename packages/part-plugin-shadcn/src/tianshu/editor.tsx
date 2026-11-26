import type { ReactElement, ReactNode } from 'react'
import { cn } from '../lib/utils.ts'
import { TianshuIcon } from './icons.tsx'
import { TianshuCrumbs, TianshuMark, toneDotClass } from './shell.tsx'
import type {
  ITianshuCrumb,
  ITianshuEditorModeGroup,
  ITianshuEditorSyncStatus,
  ITianshuSegmentOption
} from './types.ts'

/** Props for `TianshuSegmentedControl`. */
export type ITianshuSegmentedControlProps = {
  readonly items: readonly ITianshuSegmentOption[]
  readonly value: string
  readonly onChange: (id: string) => void
  readonly ariaLabel?: string
  readonly className?: string
}

/** Normative compact segmented toggle group used in editor toolbars and structured inspectors. */
export function TianshuSegmentedControl(props: ITianshuSegmentedControlProps): ReactElement {
  return (
    <div className={cn('ts-seg-ctl', props.className)} role="group" aria-label={props.ariaLabel}>
      {props.items.map((item) => {
        /** Whether this segment is active. */
        const active = item.id === props.value
        return (
          <button
            key={item.id}
            type="button"
            disabled={item.disabled}
            aria-pressed={active}
            className={cn(active ? 'ts-on' : undefined)}
            onClick={() => props.onChange(item.id)}
          >
            {item.label}
          </button>
        )
      })}
    </div>
  )
}

/** Props for `TianshuEditorBar`. */
export type ITianshuEditorBarProps = {
  readonly brandTitle?: string
  readonly crumbs: readonly ITianshuCrumb[]
  readonly crumbsAriaLabel?: string
  readonly modeGroups?: readonly ITianshuEditorModeGroup[]
  readonly onUndo?: () => void
  readonly undoLabel?: string
  readonly canUndo?: boolean
  readonly onRedo?: () => void
  readonly redoLabel?: string
  readonly canRedo?: boolean
  readonly syncStatus?: ITianshuEditorSyncStatus
  readonly utilitySlot?: ReactNode
  readonly primaryAction?: ReactNode
  readonly className?: string
}

/**
 * Normative 48px editor top bar with Tianshu brand mark, connected project/page crumbs, segmented
 * mode controls, undo/redo icon actions, sync status pill, utility controls, and single primary
 * action slot. All user-visible labels are supplied by the caller.
 */
export function TianshuEditorBar(props: ITianshuEditorBarProps): ReactElement {
  /** Mode control groups rendered after the brand/crumbs separator. */
  const groups = props.modeGroups ?? []
  return (
    <header className={cn('ts-ed-bar', props.className)}>
      <span className="inline-flex items-center gap-[var(--s2)] font-semibold tracking-[0.02em]">
        <TianshuMark size={18} />
        {props.brandTitle !== undefined ? <span>{props.brandTitle}</span> : null}
      </span>
      <TianshuCrumbs items={props.crumbs} ariaLabel={props.crumbsAriaLabel} />
      {groups.length > 0 || props.onUndo !== undefined || props.onRedo !== undefined ? (
        <span className="ts-sep" aria-hidden="true" />
      ) : null}
      {groups.map((group) => (
        <TianshuSegmentedControl
          key={group.id}
          items={group.items}
          value={group.value}
          onChange={group.onChange}
          ariaLabel={group.ariaLabel}
        />
      ))}
      {props.onUndo !== undefined ? (
        <button
          type="button"
          className="ts-icon-btn"
          onClick={props.onUndo}
          disabled={props.canUndo === false}
          aria-label={props.undoLabel}
          title={props.undoLabel}
        >
          <TianshuIcon name="undo" />
        </button>
      ) : null}
      {props.onRedo !== undefined ? (
        <button
          type="button"
          className="ts-icon-btn"
          onClick={props.onRedo}
          disabled={props.canRedo === false}
          aria-label={props.redoLabel}
          title={props.redoLabel}
        >
          <TianshuIcon name="redo" />
        </button>
      ) : null}
      <div className="ts-ed-bar-right">
        {props.syncStatus !== undefined ? (
          <span className="ts-sync" data-sync-tone={props.syncStatus.tone ?? 'ok'}>
            <span className={toneDotClass(props.syncStatus.tone ?? 'ok')} aria-hidden="true" />
            <span>{props.syncStatus.label}</span>
          </span>
        ) : null}
        {props.utilitySlot}
        {props.primaryAction}
      </div>
    </header>
  )
}

/** Props for `TianshuEditorLayout`. */
export type ITianshuEditorLayoutProps = {
  readonly bar: ReactNode
  readonly leftPane: ReactNode
  readonly canvas: ReactNode
  readonly rightPane: ReactNode
  readonly leftAriaLabel?: string
  readonly canvasAriaLabel?: string
  readonly rightAriaLabel?: string
  readonly className?: string
}

/**
 * Normative three-pane editor shell: 48px bar + 264px left pane / 1fr 8px dot-grid canvas / 320px
 * right inspector pane. The canvas wrapper itself never carries a selection border; only the
 * selected node inside the canvas draws a selection outline.
 */
export function TianshuEditorLayout(props: ITianshuEditorLayoutProps): ReactElement {
  return (
    <div className={cn('ts-ed', props.className)}>
      {props.bar}
      <div className="ts-ed-body">
        <aside className="ts-pane ts-pane-left" aria-label={props.leftAriaLabel}>
          {props.leftPane}
        </aside>
        <main className="ts-canvas-wrap" aria-label={props.canvasAriaLabel}>
          {props.canvas}
        </main>
        <aside className="ts-pane ts-pane-right" aria-label={props.rightAriaLabel}>
          {props.rightPane}
        </aside>
      </div>
    </div>
  )
}

/** Props for `TianshuEditorPaneHeader`. */
export type ITianshuEditorPaneHeaderProps = {
  readonly title: string
  readonly subtitle?: ReactNode
  readonly monoMeta?: string
  readonly className?: string
}

/** Normative sticky 40px header for left palette/outline and right inspector panes. */
export function TianshuEditorPaneHeader(props: ITianshuEditorPaneHeaderProps): ReactElement {
  return (
    <div className={cn('ts-pane-h', props.className)}>
      <span>{props.title}</span>
      {props.subtitle !== undefined ? (
        <span className="ts-faint font-normal">{props.subtitle}</span>
      ) : null}
      {props.monoMeta !== undefined ? (
        <span className="ts-mono ml-auto">{props.monoMeta}</span>
      ) : null}
    </div>
  )
}
