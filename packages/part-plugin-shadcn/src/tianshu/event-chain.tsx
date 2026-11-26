import type { ReactElement, ReactNode } from 'react'
import { cn } from '../lib/utils.ts'
import { TianshuIcon } from './icons.tsx'
import type { ITianshuEventStep } from './types.ts'

/** Props for `TianshuEventChain`. */
export type ITianshuEventChainProps = {
  readonly steps: readonly ITianshuEventStep[]
  readonly emptyLabel?: string
  readonly addLabel?: string
  readonly onAdd?: () => void
  readonly footer?: ReactNode
  readonly className?: string
}

/** Normative connected-steps event chain (`debounce -> effect -> dialog`) for editor inspectors. */
export function TianshuEventChain(props: ITianshuEventChainProps): ReactElement {
  return (
    <div className={cn('grid gap-[var(--s2)]', props.className)}>
      {props.steps.length > 0 ? (
        <div className="ts-chain">
          {props.steps.map((step) => (
            <div key={step.id} className={cn('ts-step', step.accent ? 'ts-step-acc' : undefined)}>
              <span className="ts-pt" aria-hidden="true" />
              <div className="ts-card-s">
                <span>{step.label}</span>
                {step.code !== undefined ? <span className="ts-mono">{step.code}</span> : null}
                {step.trailing}
              </div>
            </div>
          ))}
        </div>
      ) : props.emptyLabel !== undefined ? (
        <p className="m-0 text-[12px] ts-faint">{props.emptyLabel}</p>
      ) : null}
      {props.onAdd !== undefined && props.addLabel !== undefined ? (
        <button
          type="button"
          className="ts-btn ts-btn-sm ts-btn-ghost justify-self-start"
          onClick={props.onAdd}
        >
          <TianshuIcon name="plus" />
          <span>{props.addLabel}</span>
        </button>
      ) : null}
      {props.footer}
    </div>
  )
}
