/** Pure leaf status pill (`status-pill`) for DataTable cells and status tags, zero hooks. */
import type { ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'

/** Semantic tone Tailwind utility classes backed by design tokens. */
const TONE_CLASSES: Readonly<Record<string, string>> = {
  success: 'bg-[color-mix(in_oklch,var(--ok)_16%,transparent)] text-[var(--ok)]',
  warning: 'bg-[color-mix(in_oklch,var(--warn)_16%,transparent)] text-[var(--warn)]',
  danger: 'bg-[color-mix(in_oklch,var(--danger)_16%,transparent)] text-[var(--danger)]',
  info: 'bg-[color-mix(in_oklch,var(--indigo)_16%,transparent)] text-[var(--indigo)]',
  neutral: 'bg-[var(--surface-2)] text-[var(--text-2)]'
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
  const toneKey = props.tone && props.tone in TONE_CLASSES ? props.tone : 'neutral'
  const toneClass = TONE_CLASSES[toneKey] ?? TONE_CLASSES.neutral
  return (
    <span
      {...(props.attrs as object)}
      data-part-custom="status-pill"
      data-tone={toneKey}
      role="status"
      onClick={() => props.onPress?.(text)}
      className={`inline-flex w-fit self-start items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${toneClass} ${props.className ?? ''}`}
    >
      {text}
    </span>
  )
}

export default definePart({
  component: 'StatusPill',
  escape: {
    reason: 'maps the status tone to its token colours on one native span',
    kind: 'primitive'
  },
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
