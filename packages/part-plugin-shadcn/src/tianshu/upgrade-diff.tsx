import type { ReactElement } from 'react'
import { cn } from '../lib/utils.ts'

/** One dependency/version change row rendered in `TianshuUpgradeDiff`. */
export type ITianshuUpgradeDiffRow = {
  readonly name: string
  readonly from: string
  readonly to: string
}

/** Props for `TianshuUpgradeDiff`. */
export type ITianshuUpgradeDiffProps = {
  readonly title: string
  readonly subtitle?: string
  readonly packageHeader: string
  readonly beforeHeader: string
  readonly afterHeader: string
  readonly rows: readonly ITianshuUpgradeDiffRow[]
  readonly notes?: string
  readonly applyLabel?: string
  readonly undoLabel?: string
  readonly onApply?: () => void
  readonly onUndo?: () => void
  readonly className?: string
}

/** Normative audited upgrade-offer diff table with Apply and Undo actions. */
export function TianshuUpgradeDiff(props: ITianshuUpgradeDiffProps): ReactElement {
  return (
    <section className={cn('ts-panel grid gap-[var(--s4)]', props.className)}>
      <div className="grid gap-[4px]">
        <h3 className="m-0 text-[15px] font-semibold">{props.title}</h3>
        {props.subtitle !== undefined ? (
          <p className="m-0 text-[13px] ts-muted">{props.subtitle}</p>
        ) : null}
      </div>
      <table className="ts-table">
        <thead>
          <tr>
            <th>{props.packageHeader}</th>
            <th>{props.beforeHeader}</th>
            <th>{props.afterHeader}</th>
          </tr>
        </thead>
        <tbody>
          {props.rows.map((row) => (
            <tr key={row.name}>
              <td className="ts-mono">{row.name}</td>
              <td className="ts-mono ts-muted">{row.from}</td>
              <td className="ts-mono text-[var(--accent)]">{row.to}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {props.notes !== undefined ? <p className="m-0 text-[13px] ts-muted">{props.notes}</p> : null}
      {props.onApply !== undefined || props.onUndo !== undefined ? (
        <div className="ts-form-foot">
          {props.onUndo !== undefined && props.undoLabel !== undefined ? (
            <button type="button" className="ts-btn ts-btn-sm ts-btn-ghost" onClick={props.onUndo}>
              {props.undoLabel}
            </button>
          ) : null}
          {props.onApply !== undefined && props.applyLabel !== undefined ? (
            <button
              type="button"
              className="ts-btn ts-btn-sm ts-btn-primary"
              onClick={props.onApply}
            >
              {props.applyLabel}
            </button>
          ) : null}
        </div>
      ) : null}
    </section>
  )
}
