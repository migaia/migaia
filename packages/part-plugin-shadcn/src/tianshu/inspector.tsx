import type { ReactElement, ReactNode } from 'react'
import { cn } from '../lib/utils.ts'
import type { ITianshuEventStep, ITianshuInspectorRow } from './types.ts'

/** Props for `TianshuInspectorSection`. */
export type ITianshuInspectorSectionProps = {
  readonly title: string
  readonly rows?: readonly ITianshuInspectorRow[]
  readonly children?: ReactNode
  readonly className?: string
}

/** Normative inspector section with 12px muted heading and 96px/1fr key-value property grid. */
export function TianshuInspectorSection(props: ITianshuInspectorSectionProps): ReactElement {
  return (
    <section className={cn('ts-insp-sec', props.className)}>
      <h4>{props.title}</h4>
      {props.rows !== undefined && props.rows.length > 0 ? (
        <div className="ts-kv">
          {props.rows.map((row) => (
            <div key={row.id} className="contents">
              <span className="ts-muted">{row.label}</span>
              <div>{row.control}</div>
            </div>
          ))}
        </div>
      ) : null}
      {props.children}
    </section>
  )
}

/** Props for `TianshuEventChain`. */
export type ITianshuEventChainProps = {
  readonly steps: readonly ITianshuEventStep[]
  readonly footer?: ReactNode
  readonly className?: string
}

/** Normative connected-steps event chain (`debounce -> effect -> dialog`) for editor inspectors. */
export function TianshuEventChain(props: ITianshuEventChainProps): ReactElement {
  return (
    <div className={cn('grid gap-[var(--s2)]', props.className)}>
      <div className="ts-chain">
        {props.steps.map((step) => (
          <div key={step.id} className={cn('ts-step', step.accent ? 'ts-step-acc' : undefined)}>
            <span className="ts-pt" aria-hidden="true" />
            <div className="ts-card-s">
              <span>{step.label}</span>
              {step.code !== undefined ? <span className="ts-mono">{step.code}</span> : null}
            </div>
          </div>
        ))}
      </div>
      {props.footer}
    </div>
  )
}
