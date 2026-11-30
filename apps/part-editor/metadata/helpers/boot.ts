/** Browser preference detection, `?lang=` inheritance, and ticket-session + local health check. */
import { defineHelper } from '@migaia/part-host'
import type { IStudioThemeMode } from '../stores/ui.ts'

const THEME_KEY = 'tianshu:editor-theme'
const LOCALE_KEY = 'tianshu:editor-locale'
const SHARED_LOCALE_KEY = 'tianshu:locale'
const HTML_LANG: Readonly<Record<'en' | 'zh', string>> = { en: 'en', zh: 'zh-CN' }

/** Reads `?lang=zh|en`, then persisted locale, then browser language, and sets `<html lang>`. */
export function detectInitialLocale(): 'en' | 'zh' {
  let resolved: 'en' | 'zh' | undefined
  try {
    const langParam =
      typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('lang') : null
    if (langParam === 'en' || langParam === 'zh') {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(LOCALE_KEY, langParam)
        localStorage.setItem(SHARED_LOCALE_KEY, langParam)
      }
      resolved = langParam
    } else if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem(LOCALE_KEY) ?? localStorage.getItem(SHARED_LOCALE_KEY)
      if (saved === 'en' || saved === 'zh') resolved = saved
    }
  } catch {
    // Fall back to navigator language.
  }
  const locale: 'en' | 'zh' =
    resolved ??
    (typeof navigator !== 'undefined' && navigator.language.toLowerCase().startsWith('zh')
      ? 'zh'
      : 'en')
  if (typeof document !== 'undefined') document.documentElement.lang = HTML_LANG[locale]
  return locale
}

/** Reads persisted theme preference (`system` by default). */
export function detectInitialThemeMode(): IStudioThemeMode {
  try {
    const saved = typeof localStorage !== 'undefined' ? localStorage.getItem(THEME_KEY) : null
    if (saved === 'dark' || saved === 'light' || saved === 'system') return saved
  } catch {
    // Fall back to system.
  }
  return 'system'
}

/** Browser-side health probe against a local dev server's `/__part/health` endpoint. */
export async function probeLocalDevHealth(devOrigin: string): Promise<boolean> {
  if (typeof fetch !== 'function' || !devOrigin) return false
  try {
    const res = await fetch(`${devOrigin.replace(/\/+$/, '')}/__part/health`, {
      signal: AbortSignal.timeout(1500)
    })
    return res.ok
  } catch {
    return false
  }
}

/** Loads authenticated ticket-path session info from `GET /api/session` and probes local health. */
export async function loadTicketSession() {
  if (typeof fetch !== 'function') return null
  const res = await fetch('/api/session', { credentials: 'same-origin' }).catch(() => undefined)
  if (!res?.ok) return null
  const body = (await res.json().catch(() => undefined)) as
    | {
        readonly user?: { readonly name?: string; readonly displayName?: string; readonly email?: string }
        readonly editor?: { readonly tenant?: string; readonly project?: string }
        readonly previewUrl?: string | null
        readonly mode?: 'local' | 'cloud'
        readonly localDevOrigin?: string | null
      }
    | undefined
  if (!body?.editor?.project) return null
  const org = body.editor.tenant ?? 'org'
  const project = body.editor.project
  const mode = body.mode === 'local' ? 'local' : 'cloud'
  const localDevOrigin = typeof body.localDevOrigin === 'string' ? body.localDevOrigin : null
  const localReachable = mode === 'local' && localDevOrigin ? await probeLocalDevHealth(localDevOrigin) : undefined
  return {
    projectId: `${org}/${project}`, previewUrl: typeof body.previewUrl === 'string' ? body.previewUrl : '',
    org, project, mode, localDevOrigin, localReachable,
    userName: body.user?.name || body.user?.displayName || '', userEmail: body.user?.email || ''
  }
}

export default defineHelper({})
