import type { ReactElement, ReactNode } from 'react'
import { cn } from '../lib/utils.ts'
import type { ITianshuContractRow, ITianshuGraphRelationItem } from './graph-inspector.tsx'

/** One action button rendered in the footer of `TianshuMaterialDetail`. */
export type ITianshuMaterialAction = {
  readonly id: string
  readonly label: string
  readonly primary?: boolean
  readonly danger?: boolean
  readonly disabled?: boolean
  readonly reason?: string
  readonly onClick: () => void
}

/** Props for `TianshuMaterialDetail`. */
export type ITianshuMaterialDetailProps = {
  readonly kindLabel: string
  readonly scopeLabel?: string
  readonly title: string
  /** When true, renders `title` in code style (used for raw ids without a localized title). */
  readonly titleMono?: boolean
  readonly address: string
  readonly location?: string
  readonly description?: string
  readonly contractLabel?: string
  readonly contractRows?: readonly ITianshuContractRow[]
  readonly sourceLabel?: string
  readonly source?: string
  readonly relationsLabel?: string
  readonly relations?: readonly ITianshuGraphRelationItem[]
  readonly onSelectRelation?: (id: string) => void
  readonly actions?: readonly ITianshuMaterialAction[]
  readonly children?: ReactNode
  readonly className?: string
}

/** Normative Material Management Center unit detail panel (zero hardcoded text). */
export function TianshuMaterialDetail(props: ITianshuMaterialDetailProps): ReactElement {
  return (
    <section className={cn('ts-panel grid gap-[var(--s5)]', props.className)}>
      <div className="flex flex-wrap items-start justify-between gap-[var(--s3)]">
        <div className="grid gap-[var(--s1)] min-w-0">
          <div className="flex items-center gap-[var(--s2)]">
            <span className="ts-tag">{props.kindLabel}</span>
            {props.scopeLabel !== undefined ? (
              <span className="ts-tag">{props.scopeLabel}</span>
            ) : null}
          </div>
          <h2 className="m-0 text-[20px] font-semibold truncate">
            {props.titleMono === true ? (
              <code className="ts-mono font-mono font-semibold">{props.title}</code>
            ) : (
              props.title
            )}
          </h2>
          <div className="flex flex-wrap items-center gap-[var(--s3)]">
            <code className="ts-mono">{props.address}</code>
            {props.location !== undefined ? (
              <code className="ts-mono">{props.location}</code>
            ) : null}
          </div>
        </div>
      </div>
      {props.description !== undefined ? (
        <p className="m-0 text-[14px] ts-muted">{props.description}</p>
      ) : null}
      {props.contractRows !== undefined && props.contractRows.length > 0 ? (
        <div className="grid gap-[var(--s2)]">
          {props.contractLabel !== undefined ? (
            <div className="ts-label">{props.contractLabel}</div>
          ) : null}
          <div className="ts-kv">
            {props.contractRows.map((row) => (
              <div key={row.id} className="contents">
                <span className="ts-muted">{row.label}</span>
                <span className="ts-mono">{row.value}</span>
              </div>
            ))}
          </div>
        </div>
      ) : null}
      {props.children}
      {props.source !== undefined ? (
        <div className="grid gap-[var(--s2)]">
          {props.sourceLabel !== undefined ? (
            <div className="ts-label">{props.sourceLabel}</div>
          ) : null}
          <pre className="m-0 p-[var(--s4)] rounded-[var(--r-ctl)] border border-[var(--line-soft)] bg-[var(--bg)] overflow-auto text-[12px] ts-mono max-h-[320px]">
            <code>{props.source}</code>
          </pre>
        </div>
      ) : null}
      {props.relations !== undefined && props.relations.length > 0 ? (
        <div className="grid gap-[var(--s2)]">
          {props.relationsLabel !== undefined ? (
            <div className="ts-label">{props.relationsLabel}</div>
          ) : null}
          <div className="flex flex-wrap gap-[var(--s2)]">
            {props.relations.map((rel) => (
              <button
                key={`${rel.edgeKind}:${rel.id}`}
                type="button"
                className="ts-btn ts-btn-sm"
                onClick={() => props.onSelectRelation?.(rel.id)}
              >
                {rel.mono === true ? (
                  <code className="ts-mono font-mono">{rel.label}</code>
                ) : (
                  <span>{rel.label}</span>
                )}
                <span className="ts-mono">{rel.edgeKind}</span>
              </button>
            ))}
          </div>
        </div>
      ) : null}
      {props.actions !== undefined && props.actions.length > 0 ? (
        <div className="ts-form-foot">
          {props.actions.map((act) => (
            <button
              key={act.id}
              type="button"
              disabled={act.disabled}
              title={act.reason}
              className={cn(
                'ts-btn ts-btn-sm',
                act.primary === true
                  ? 'ts-btn-primary'
                  : act.danger === true
                    ? 'ts-btn-danger'
                    : undefined
              )}
              onClick={act.onClick}
            >
              {act.label}
            </button>
          ))}
        </div>
      ) : null}
    </section>
  )
}
