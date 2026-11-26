import type { ReactElement, ReactNode } from 'react'
import { cn } from '../lib/utils.ts'
import { TianshuCrumbs } from './crumbs.tsx'
import { TianshuIcon } from './icons.tsx'
import { TianshuMark, toneDotClass } from './mark.tsx'
import { TianshuSegmentedControl } from './segmented-control.tsx'
import type { ITianshuCrumb, ITianshuEditorModeGroup, ITianshuEditorSyncStatus } from './types.ts'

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
 * Normative 48px editor top bar with brand mark, crumbs, segmented controls, undo/redo, and sync
 * dot.
 */
export function TianshuEditorBar(props: ITianshuEditorBarProps): ReactElement {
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
