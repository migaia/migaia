import type { ReactElement, ReactNode } from 'react'
import { cn } from '../lib/utils.ts'
import { TianshuSegmentedControl } from './editor.tsx'
import { TianshuIcon } from './icons.tsx'
import type { ITianshuEventStep, ITianshuInspectorRow, ITianshuSelectOption } from './types.ts'

/** Props for `TianshuInspectorSection`. */
export type ITianshuInspectorSectionProps = {
  readonly title: string
  readonly rows?: readonly ITianshuInspectorRow[]
  readonly emptyLabel?: string
  readonly children?: ReactNode
  readonly className?: string
}

/** Normative inspector section with 12px muted heading and 96px/1fr key-value property grid. */
export function TianshuInspectorSection(props: ITianshuInspectorSectionProps): ReactElement {
  /** Whether structured rows exist. */
  const hasRows = props.rows !== undefined && props.rows.length > 0
  return (
    <section className={cn('ts-insp-sec', props.className)}>
      <h4>{props.title}</h4>
      {hasRows ? (
        <div className="ts-kv">
          {props.rows!.map((row) => (
            <div key={row.id} className="contents">
              <span className="ts-muted">{row.label}</span>
              <div>{row.control}</div>
            </div>
          ))}
        </div>
      ) : props.children === undefined && props.emptyLabel !== undefined ? (
        <p className="m-0 text-[12px] ts-faint">{props.emptyLabel}</p>
      ) : null}
      {props.children}
    </section>
  )
}

/** Props for `TianshuInspectorInput`. */
export type ITianshuInspectorInputProps = {
  readonly value: string
  readonly onChange: (value: string) => void
  readonly type?: 'text' | 'number'
  readonly placeholder?: string
  readonly ariaLabel?: string
  readonly disabled?: boolean
  readonly numeric?: boolean
  readonly className?: string
}

/** Compact 32px structured text/number input for inspector key-value rows. */
export function TianshuInspectorInput(props: ITianshuInspectorInputProps): ReactElement {
  return (
    <input
      type={props.type ?? 'text'}
      value={props.value}
      placeholder={props.placeholder}
      aria-label={props.ariaLabel}
      disabled={props.disabled}
      onChange={(event) => props.onChange(event.target.value)}
      className={cn(
        'ts-input w-full',
        props.numeric === true || props.type === 'number' ? 'ts-num' : undefined,
        props.className
      )}
    />
  )
}

/** Props for `TianshuInspectorSelect`. */
export type ITianshuInspectorSelectProps = {
  readonly value: string
  readonly options: readonly ITianshuSelectOption[]
  readonly onChange: (value: string) => void
  readonly ariaLabel?: string
  readonly disabled?: boolean
  readonly className?: string
}

/** Compact 32px structured select control for inspector key-value rows. */
export function TianshuInspectorSelect(props: ITianshuInspectorSelectProps): ReactElement {
  return (
    <select
      value={props.value}
      aria-label={props.ariaLabel}
      disabled={props.disabled}
      onChange={(event) => props.onChange(event.target.value)}
      className={cn('ts-input w-full', props.className)}
    >
      {props.options.map((opt) => (
        <option key={opt.value} value={opt.value}>
          {opt.label}
        </option>
      ))}
    </select>
  )
}

/** Props for `TianshuInspectorSwitch`. */
export type ITianshuInspectorSwitchProps = {
  readonly checked: boolean
  readonly onLabel: string
  readonly offLabel: string
  readonly onChange: (checked: boolean) => void
  readonly ariaLabel?: string
  readonly disabled?: boolean
  readonly className?: string
}

/**
 * Structured binary segmented switch (`onLabel` / `offLabel`) matching the Tianshu inspector
 * reference.
 */
export function TianshuInspectorSwitch(props: ITianshuInspectorSwitchProps): ReactElement {
  return (
    <TianshuSegmentedControl
      ariaLabel={props.ariaLabel}
      value={props.checked ? 'on' : 'off'}
      onChange={(next) => props.onChange(next === 'on')}
      className={cn('w-max', props.className)}
      items={[
        { id: 'on', label: props.onLabel, disabled: props.disabled },
        { id: 'off', label: props.offLabel, disabled: props.disabled }
      ]}
    />
  )
}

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
