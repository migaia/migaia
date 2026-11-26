import type { ReactElement, ReactNode } from 'react'
import { cn } from '../lib/utils.ts'
import { TianshuSegmentedControl } from './segmented-control.tsx'
import type { ITianshuInspectorRow, ITianshuSelectOption } from './types.ts'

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

/** Structured binary segmented switch (`onLabel` / `offLabel`) matching the Tianshu inspector. */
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
