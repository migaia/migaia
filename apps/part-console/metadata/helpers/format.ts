/**
 * Declared helper unit (`defineHelper`): locale-aware `Intl` formatters for timestamps, counts, and
 * byte sizes used across console tables, audit logs, history, builds, and assets.
 */
import { defineHelper } from '@migaia/part-host'

/** Normalizes short console locale tags (`zh` / `en`) to BCP-47 tags for `Intl` APIs. */
export function bcp47Locale(locale: string): string {
  return locale.startsWith('zh') ? 'zh-CN' : 'en-US'
}

/** Formats an ISO timestamp or epoch ms via `Intl.DateTimeFormat`. */
export function formatDateTime(value: string | number | undefined, locale: string): string {
  if (value === undefined || value === '') return '—'
  /** Parsed Date instance. */
  const date = typeof value === 'number' ? new Date(value) : new Date(value)
  if (Number.isNaN(date.getTime())) return String(value)
  return new Intl.DateTimeFormat(bcp47Locale(locale), {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false
  }).format(date)
}

/** Formats an integer or decimal count via `Intl.NumberFormat`. */
export function formatNumber(value: number | undefined, locale: string): string {
  if (value === undefined || !Number.isFinite(value)) return '0'
  return new Intl.NumberFormat(bcp47Locale(locale)).format(value)
}

/** Formats a byte length (`B`, `KB`, `MB`, `GB`) via `Intl.NumberFormat`. */
export function formatBytes(bytes: number | undefined, locale: string): string {
  if (bytes === undefined || !Number.isFinite(bytes) || bytes < 0) return '0 B'
  /** Fixed 4-unit size ladder (compile-time constant). */
  const units = ['B', 'KB', 'MB', 'GB'] as const
  /** Scaled numeric value. */
  let scaled = bytes
  /** Unit index in `units`. */
  let idx = 0
  while (scaled >= 1024 && idx < units.length - 1) {
    scaled /= 1024
    idx += 1
  }
  /** Locale-formatted number with at most 1 decimal digit for scaled units. */
  const formatted = new Intl.NumberFormat(bcp47Locale(locale), {
    maximumFractionDigits: idx === 0 ? 0 : 1
  }).format(scaled)
  return `${formatted} ${units[idx]}`
}

export default defineHelper({})
