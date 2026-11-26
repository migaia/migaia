/**
 * Declared helper unit (`defineHelper`): locale-aware `Intl` formatters for timestamps, relative
 * times, counts, byte sizes, and human-readable audit activity sentences across console screens.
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
  if (Number.isNaN(date.getTime())) return '—'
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

/**
 * Formats an ISO timestamp or epoch ms as a localized relative string via `Intl.RelativeTimeFormat`
 * alongside the formatted absolute timestamp for tooltips.
 */
export function formatRelativeTime(
  value: string | number | undefined,
  locale: string
): { readonly relative: string; readonly absolute: string } {
  if (value === undefined || value === '') return { relative: '—', absolute: '' }
  const date = typeof value === 'number' ? new Date(value) : new Date(value)
  if (Number.isNaN(date.getTime())) return { relative: '—', absolute: '' }
  const absolute = formatDateTime(date.getTime(), locale)
  const diffSec = Math.round((date.getTime() - Date.now()) / 1000)
  const absSec = Math.abs(diffSec)
  const rtf = new Intl.RelativeTimeFormat(bcp47Locale(locale), { numeric: 'auto' })
  if (absSec < 45) return { relative: locale.startsWith('en') ? 'just now' : '刚刚', absolute }
  if (absSec < 3600) return { relative: rtf.format(Math.round(diffSec / 60), 'minute'), absolute }
  if (absSec < 86400) return { relative: rtf.format(Math.round(diffSec / 3600), 'hour'), absolute }
  if (absSec < 2592000) return { relative: rtf.format(Math.round(diffSec / 86400), 'day'), absolute }
  return { relative: rtf.format(Math.round(diffSec / 2592000), 'month'), absolute }
}

/** Localized verb phrases for catalog audit commands (never shows raw `cmd.name`). */
const AUDIT_COMMAND_VERBS: Readonly<Record<string, { readonly zh: string; readonly en: string }>> = {
  'auth.signup': { zh: '注册了账号', en: 'signed up' },
  'auth.login': { zh: '登录了控制台', en: 'signed in' },
  'auth.logout': { zh: '退出了登录', en: 'signed out' },
  'auth.createPersonalToken': { zh: '签发了个人访问令牌', en: 'issued a personal access token' },
  'org.createTenant': { zh: '创建了团队租户', en: 'created team tenant' },
  'org.renameTenant': { zh: '更新了租户名称', en: 'renamed tenant' },
  'org.inviteMember': { zh: '邀请了租户成员', en: 'invited a member' },
  'org.invite': { zh: '邀请了租户成员', en: 'invited a member' },
  'org.acceptInvite': { zh: '接受了租户邀请', en: 'accepted a tenant invite' },
  'org.createWorkspace': { zh: '创建了工作空间', en: 'created workspace' },
  'org.createProject': { zh: '新建了项目', en: 'created project' },
  'org.updateProject': { zh: '更新了项目设置', en: 'updated project' },
  'org.copyProject': { zh: '复制了项目', en: 'copied project' },
  'project.copy': { zh: '复制了项目', en: 'copied project' },
  'tree.push': { zh: '推送了项目元数据', en: 'pushed project metadata' },
  'build.create': { zh: '触发了项目构建', en: 'triggered a build' },
  'delivery.build': { zh: '触发了项目构建', en: 'triggered a build' },
  'delivery.publish': { zh: '发布了环境版本', en: 'published a build' },
  'delivery.promote': { zh: '晋升了发布环境', en: 'promoted a release' },
  'delivery.rollback': { zh: '回滚了发布环境', en: 'rolled back a release' },
  'env.publish': { zh: '发布了环境版本', en: 'published to environment' },
  'env.promote': { zh: '晋升了发布环境', en: 'promoted environment' },
  'env.rollback': { zh: '回滚了发布环境', en: 'rolled back environment' },
  'preset.create': { zh: '创建了项目预设', en: 'created preset' },
  'material.create': { zh: '创建了共享物料库', en: 'created material library' },
  'editor.launch': { zh: '在编辑器中打开了项目', en: 'opened project in editor' }
}

/**
 * Formats one audit event into a natural localized sentence with zero raw command identifiers.
 */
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
  const isEn = locale.startsWith('en')
  const rawCmd = (entry.command || entry.action || '').trim()
  const verbEntry = AUDIT_COMMAND_VERBS[rawCmd]
  const verb =
    verbEntry !== undefined
      ? isEn
        ? verbEntry.en
        : verbEntry.zh
      : isEn
        ? 'updated workspace'
        : '执行了空间操作'
  const actor = (entry.actor ?? '').trim()
  const displayActor =
    actor !== '' && !/^[a-z0-9]{16,}$/i.test(actor) ? actor : isEn ? 'Member' : '成员'
  const target = (entry.project || entry.workspace || entry.target || '').trim()
  if (target !== '' && !/^[a-z0-9]{16,}$/i.test(target)) {
    return isEn ? `${displayActor} ${verb} ${target}` : `${displayActor}${verb} ${target}`
  }
  return isEn ? `${displayActor} ${verb}` : `${displayActor}${verb}`
}

/** Formats an integer or decimal count via `Intl.NumberFormat`. */
export function formatNumber(value: number | undefined, locale: string): string {
  if (value === undefined || !Number.isFinite(value)) return '0'
  return new Intl.NumberFormat(bcp47Locale(locale)).format(value)
}

/** Formats a byte length (`B`, `KB`, `MB`, `GB`) via `Intl.NumberFormat`. */
export function formatBytes(bytes: number | undefined, locale: string): string {
  if (bytes === undefined || !Number.isFinite(bytes) || bytes < 0) return '0 B'
  /** Fixed binary unit labels (length 4). */
  const units = ['B', 'KB', 'MB', 'GB'] as const
  let scaled = bytes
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
