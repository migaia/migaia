import type { ReactElement, ReactNode } from 'react'
import { cn } from '../lib/utils.ts'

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

/** Normative three-pane editor shell: 48px bar + 264px left pane / 1fr canvas / 320px right pane. */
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
