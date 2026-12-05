/** Pure `Intl` date, relative-time, number, and byte formatters, plus the short build id token. */
import { defineHelper, normalizeUiLocale } from '@migaia/part-host'
import {
  formatDateTime as runtimeFormatDateTime,
  formatNumber as runtimeFormatNumber,
  formatRelativeTime as runtimeFormatRelativeTime
} from '@migaia/part-runtime'
import { CONSOLE_DEFAULT_LOCALE } from './preferences.ts'
import { tConsole } from '../messages/console.ts'

/** BCP-47 locale tags keyed by canonical console UI locale. */
const BCP47_BY_LOCALE = { zh: 'zh-CN', en: 'en-US' } as const

/** Normalizes short console locale tags (`zh` / `en`) to BCP-47 tags for `Intl` APIs. */
export function bcp47Locale(locale: string): string {
  return BCP47_BY_LOCALE[normalizeUiLocale(locale, CONSOLE_DEFAULT_LOCALE)]
}

/** Formats an ISO timestamp or epoch ms via `@migaia/part-runtime` `formatDateTime`. */
export function formatDateTime(value: string | number | undefined, locale: string): string {
  if (value === undefined || value === '') return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return runtimeFormatDateTime(date, bcp47Locale(locale), {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false
  })
}

/** Formats an ISO timestamp or epoch ms as a localized relative time + absolute tooltip. */
export function formatRelativeTime(
  value: string | number | undefined,
  locale: string
): { readonly relative: string; readonly absolute: string } {
  if (value === undefined || value === '') return { relative: '—', absolute: '' }
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return { relative: '—', absolute: '' }
  const absolute = formatDateTime(date.getTime(), locale)
  const diffSec = Math.abs(Math.round((date.getTime() - Date.now()) / 1000))
  if (diffSec < 45) return { relative: tConsole(locale, 'time.justNow'), absolute }
  return { relative: runtimeFormatRelativeTime(date, bcp47Locale(locale)), absolute }
}

/**
 * Shortens a long build id to `#` plus its last 8 characters. Catalog build ids are `b-<epoch
 * ms>-<random>`, so the leading characters repeat across builds made close together and only the
 * random tail tells them apart.
 */
export function shortBuildToken(id: string): string {
  return `#${id.slice(-8)}`
}

/** Formats an integer or decimal count via `@migaia/part-runtime` `formatNumber`. */
export function formatNumber(value: number | undefined, locale: string): string {
  if (value === undefined || !Number.isFinite(value)) return '0'
  return runtimeFormatNumber(value, bcp47Locale(locale))
}

/** Formats a byte length (`B`, `KB`, `MB`, `GB`) via `@migaia/part-runtime` `formatNumber`. */
export function formatBytes(bytes: number | undefined, locale: string): string {
  if (bytes === undefined || !Number.isFinite(bytes) || bytes < 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB'] as const
  let scaled = bytes
  let idx = 0
  while (scaled >= 1024 && idx < units.length - 1) {
    scaled /= 1024
    idx += 1
  }
  const formatted = runtimeFormatNumber(scaled, bcp47Locale(locale), {
    maximumFractionDigits: idx === 0 ? 0 : 1
  })
  return `${formatted} ${units[idx]}`
}

export default defineHelper({})
