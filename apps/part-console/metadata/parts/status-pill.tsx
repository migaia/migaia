/**
 * Local custom component (`status-pill`) for `apps/part-console/metadata`: demonstrates a
 * project-local `definePart` component usable both directly in page trees and as a DataTable column
 * `cell` (`role: 'cell'`).
 */
import { definePart } from '@migaia/part-host'
import type { ReactNode } from 'react'

/** Tone palette for `StatusPill` badge styling (compile-time constant domain). */
const TONE_STYLES: Readonly<Record<string, Readonly<{ background: string; color: string }>>> = {
  success: { background: '#dcfce7', color: '#166534' },
  warning: { background: '#fef9c3', color: '#854d0e' },
  danger: { background: '#fee2e2', color: '#991b1b' },
  info: { background: '#dbeafe', color: '#1e40af' },
  neutral: { background: '#f3f4f6', color: '#374151' }
}

/** Props accepted by `StatusPill` (supports both direct usage and DataTable cell usage). */
export type IStatusPillProps = {
  readonly status?: string
  readonly value?: unknown
  readonly label?: string
  readonly tone?: string
  readonly onPress?: (status: string) => void
}

/** Resolves the visual tone key from explicit `tone` or semantic status label. */
function resolveTone(tone: string | undefined, text: string): string {
  if (tone && tone in TONE_STYLES) return tone
  /** Lowercased status value for keyword classification. */
  const lowered = text.toLowerCase()
  if (
    lowered.includes('ready') ||
    lowered.includes('ok') ||
    lowered.includes('logged') ||
    lowered.includes('promoted') ||
    lowered.includes('active') ||
    lowered.includes('created')
  ) {
    return 'success'
  }
  if (lowered.includes('error') || lowered.includes('fail') || lowered.includes('rollback')) {
    return 'danger'
  }
  if (lowered.includes('queued') || lowered.includes('pending') || lowered.includes('warn')) {
    return 'warning'
  }
  if (lowered.length > 0) return 'info'
  return 'neutral'
}

/** Pure React custom status pill component (`status-pill`). */
export function StatusPill(props: IStatusPillProps): ReactNode {
  /** Display label resolved from `label`, `status`, or DataTable cell `value`. */
  const raw = props.label ?? props.status ?? (props.value === undefined ? '' : String(props.value))
  /** Normalized display text. */
  const text = raw.length > 0 ? raw : 'idle'
  /** Resolved semantic tone name. */
  const toneKey = resolveTone(props.tone, text)
  /** Visual colors for the active tone. */
  const palette = TONE_STYLES[toneKey] ?? TONE_STYLES.neutral
  return (
    <span
      data-part-custom="status-pill"
      data-tone={toneKey}
      role="status"
      onClick={() => props.onPress?.(text)}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        padding: '2px 10px',
        borderRadius: 9999,
        fontSize: 12,
        fontWeight: 600,
        backgroundColor: palette.background,
        color: palette.color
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
  eventPayloads: {
    press: { type: 'shape', fields: { status: 'string' } }
  }
})
