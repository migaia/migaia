/** Unit tests for runtime i18n and Intl formatting helpers (`@migaia/part-runtime`). */
import { describe, expect, it } from 'vitest'
import {
  formatDateTime,
  formatMessage,
  formatNumber,
  formatRelativeTime,
  resolveCatalogMessage,
  resolveErrorMessage
} from '../src/i18n.ts'

describe('runtime i18n and Intl helpers', () => {
  it('formats parameterized messages, numbers, and ICU plurals', () => {
    expect(formatMessage('Hello, {name}!', { name: 'Tianshu' }, 'en')).toBe('Hello, Tianshu!')
    expect(formatMessage('Total: {count, number}', { count: 12345 }, 'en-US')).toBe('Total: 12,345')
    const tpl = '{count, plural, =0 {No builds} one {# build} other {# builds}}'
    expect(formatMessage(tpl, { count: 0 }, 'en')).toBe('No builds')
    expect(formatMessage(tpl, { count: 1 }, 'en')).toBe('1 build')
    expect(formatMessage(tpl, { count: 4 }, 'en')).toBe('4 builds')
  })

  it('formats relative times and dates via Intl without hardcoded lookup tables', () => {
    const now = Date.parse('2026-11-26T12:00:00.000Z')
    const fiveMinAgo = '2026-11-26T11:55:00.000Z'
    const enRel = formatRelativeTime(fiveMinAgo, 'en', now)
    const zhRel = formatRelativeTime(fiveMinAgo, 'zh-CN', now)
    expect(enRel).toContain('5')
    expect(enRel.toLowerCase()).toContain('minute')
    expect(zhRel).toContain('5')
    expect(zhRel).toContain('分钟')
    expect(formatNumber(4200, 'en-US')).toBe('4,200')
    expect(formatDateTime(fiveMinAgo, 'en-US', { timeZone: 'UTC', year: 'numeric' })).toContain(
      '2026'
    )
  })

  it('resolves catalog messages and error codes with locale fallback', () => {
    const catalog = {
      zh: {
        'error.AUTH_FORBIDDEN': '无权限执行此操作',
        'error.generic': '操作失败（{code}）'
      },
      en: {
        'error.AUTH_FORBIDDEN': 'You do not have permission to perform this action',
        'error.generic': 'Action failed ({code})'
      }
    }
    expect(resolveCatalogMessage(catalog, 'zh', 'error.AUTH_FORBIDDEN')).toBe('无权限执行此操作')
    expect(resolveErrorMessage(catalog, 'en', 'AUTH_FORBIDDEN')).toBe(
      'You do not have permission to perform this action'
    )
    expect(resolveErrorMessage(catalog, 'zh', 'UNKNOWN_XYZ')).toBe('操作失败（UNKNOWN_XYZ）')
  })
})
