/**
 * Declared helper unit (`defineHelper`): delegates timestamp, relative time, number, and byte
 * formatting to `@migaia/part-runtime`'s `Intl` helpers and resolves audit activity sentences via
 * `messages/console.ts` (`tConsole` + `formatMessage`) with zero hardcoded zh/en lookup tables.
 */
import { defineHelper } from '@migaia/part-host'
import {
  formatDateTime as runtimeFormatDateTime,
  formatMessage,
  formatNumber as runtimeFormatNumber,
  formatRelativeTime as runtimeFormatRelativeTime
} from '@migaia/part-runtime'
import { tConsole, type IConsoleMessageKey } from '../messages/console.ts'

/** Normalizes short console locale tags (`zh` / `en`) to BCP-47 tags for `Intl` APIs. */
export function bcp47Locale(locale: string): string {
  return locale.startsWith('zh') ? 'zh-CN' : 'en-US'
}

/** Maps catalog audit command IDs to message keys in `messages/console.ts`. */
const AUDIT_VERB_KEYS: Readonly<Record<string, IConsoleMessageKey>> = {
  'auth.signup': 'audit.verb.signup',
  'auth.login': 'audit.verb.login',
  'auth.logout': 'audit.verb.logout',
  'auth.createPersonalToken': 'audit.verb.createToken',
  'org.createTenant': 'audit.verb.createTenant',
  'org.renameTenant': 'audit.verb.renameTenant',
  'org.inviteMember': 'audit.verb.inviteMember',
  'org.invite': 'audit.verb.inviteMember',
  'org.acceptInvite': 'audit.verb.acceptInvite',
  'org.createWorkspace': 'audit.verb.createWorkspace',
  'org.createProject': 'audit.verb.createProject',
  'org.updateProject': 'audit.verb.updateProject',
  'org.copyProject': 'audit.verb.copyProject',
  'project.copy': 'audit.verb.copyProject',
  'tree.push': 'audit.verb.treePush',
  'build.create': 'audit.verb.build',
  'delivery.build': 'audit.verb.build',
  'delivery.publish': 'audit.verb.publish',
  'delivery.promote': 'audit.verb.promote',
  'delivery.rollback': 'audit.verb.rollback',
  'env.publish': 'audit.verb.publish',
  'env.promote': 'audit.verb.promote',
  'env.rollback': 'audit.verb.rollback',
  'preset.create': 'audit.verb.createPreset',
  'material.create': 'audit.verb.createMaterial',
  'editor.launch': 'audit.verb.launchEditor'
}

/** Formats an ISO timestamp or epoch ms via `@migaia/part-runtime` `formatDateTime`. */
export function formatDateTime(value: string | number | undefined, locale: string): string {
  if (value === undefined || value === '') return '—'
  const date = typeof value === 'number' ? new Date(value) : new Date(value)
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
  const date = typeof value === 'number' ? new Date(value) : new Date(value)
  if (Number.isNaN(date.getTime())) return { relative: '—', absolute: '' }
  const absolute = formatDateTime(date.getTime(), locale)
  const diffSec = Math.abs(Math.round((date.getTime() - Date.now()) / 1000))
  if (diffSec < 45) return { relative: tConsole(locale, 'time.justNow'), absolute }
  return { relative: runtimeFormatRelativeTime(date, bcp47Locale(locale)), absolute }
}

/** Formats one audit event into a natural localized sentence using `messages/console.ts`. */
export function formatAuditSentence(
  entry: {
    readonly command?: string
    readonly action?: string
    readonly actor?: string
    readonly target?: string
    readonly project?: string
    readonly workspace?: string
  },
  locale: string
): string {
  const rawCmd = (entry.command || entry.action || '').trim()
  const verbKey = AUDIT_VERB_KEYS[rawCmd] ?? 'audit.verb.fallback'
  const verb = tConsole(locale, verbKey)
  const actor = (entry.actor ?? '').trim()
  const displayActor =
    actor !== '' && !/^[a-z0-9]{16,}$/i.test(actor) ? actor : tConsole(locale, 'audit.defaultActor')
  const target = (entry.project || entry.workspace || entry.target || '').trim()
  if (target !== '' && !/^[a-z0-9]{16,}$/i.test(target)) {
    return formatMessage(tConsole(locale, 'audit.sentenceWithTarget'), {
      actor: displayActor,
      verb,
      target
    })
  }
  return formatMessage(tConsole(locale, 'audit.sentence'), { actor: displayActor, verb })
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
