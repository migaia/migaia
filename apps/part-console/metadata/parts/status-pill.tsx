/** Pure leaf status pill (`status-pill`) for DataTable cells and status tags, zero hooks. */
import type { ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'

/** Semantic tone token styles. */
const TONE_MAP: Readonly<Record<string, readonly [string, string]>> = {
  success: ['color-mix(in oklch, var(--ok) 16%, transparent)', 'var(--ok)'],
  warning: ['color-mix(in oklch, var(--warn) 16%, transparent)', 'var(--warn)'],
  danger: ['color-mix(in oklch, var(--danger) 16%, transparent)', 'var(--danger)'],
  info: ['color-mix(in oklch, var(--indigo) 16%, transparent)', 'var(--indigo)'],
  neutral: ['var(--surface-2)', 'var(--text-2)']
}

/** Props accepted by `StatusPill`. */
export type IStatusPillProps = {
  readonly status?: string
  readonly value?: string
  readonly label?: string
  readonly tone?: string
  readonly onPress?: (status: string) => void
} & IRootProps

/** Pure React custom status pill component (`status-pill`). */
export function StatusPill(props: IStatusPillProps): ReactNode {
  const text = props.label ?? props.status ?? props.value ?? ''
  const toneKey = props.tone && props.tone in TONE_MAP ? props.tone : 'neutral'
  const [backgroundColor, color] = TONE_MAP[toneKey] ?? TONE_MAP.neutral
  return (
    <span
      {...(props.attrs as object)}
      data-part-custom="status-pill"
      data-tone={toneKey}
      role="status"
      onClick={() => props.onPress?.(text)}
      style={{
        display: 'inline-flex',
        width: 'fit-content',
        alignSelf: 'flex-start',
        alignItems: 'center',
        padding: '2px 10px',
        borderRadius: 'var(--r-pill)',
        fontSize: '12px',
        fontWeight: 600,
        backgroundColor,
        color
      }}
    >
      {text}
    </span>
  )
}

export default definePart({
  component: 'StatusPill',
  role: 'cell',
  props: {
    status: 'string',
    value: 'string',
    label: 'string',
    tone: { type: 'string', options: ['success', 'warning', 'danger', 'info', 'neutral'] }
  },
  events: ['press'],
  eventPayloads: { press: { type: 'shape', fields: { status: 'string' } } }
})
