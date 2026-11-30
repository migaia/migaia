/** Browser preference detection, `?lang=` inheritance, and ticket-session + local health check. */
import { defineHelper } from '@migaia/part-host'
import type { IStudioThemeMode } from '../stores/ui.ts'

/** Storage key for persisted theme preference. */
const THEME_KEY = 'tianshu:editor-theme'
/** Storage key for persisted editor locale preference. */
const LOCALE_KEY = 'tianshu:editor-locale'
/** Shared console/editor locale storage key. */
const SHARED_LOCALE_KEY = 'tianshu:locale'

/** Reads `?lang=zh|en`, then persisted locale, then browser language. */
export function detectInitialLocale(): 'en' | 'zh' {
  try {
    if (typeof window !== 'undefined') {
      const langParam = new URLSearchParams(window.location.search).get('lang')
      if (langParam === 'en' || langParam === 'zh') {
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem(LOCALE_KEY, langParam)
          localStorage.setItem(SHARED_LOCALE_KEY, langParam)
        }
        return langParam
      }
    }
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem(LOCALE_KEY) ?? localStorage.getItem(SHARED_LOCALE_KEY)
      if (saved === 'en' || saved === 'zh') return saved
    }
  } catch {
    // Fall back to navigator language.
  }
  if (typeof navigator !== 'undefined' && navigator.language.toLowerCase().startsWith('zh')) {
    return 'zh'
  }
  return 'en'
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

/** Browser-side health probe against a local dev server's `/__part/health` endpoint (§3.3). */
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
export async function loadTicketSession(): Promise<{
  readonly projectId: string
  readonly previewUrl: string
  readonly org: string
  readonly project: string
  readonly mode: 'local' | 'cloud'
  readonly localReachable?: boolean
} | null> {
  if (typeof fetch !== 'function') return null
  const res = await fetch('/api/session', { credentials: 'same-origin' }).catch(() => undefined)
  if (res === undefined || !res.ok) return null
  const body = (await res.json().catch(() => undefined)) as
    | {
        readonly editor?: { readonly tenant?: string; readonly project?: string }
        readonly previewUrl?: string | null
        readonly mode?: 'local' | 'cloud'
        readonly localDevOrigin?: string | null
      }
    | undefined
  const editor = body?.editor
  if (!editor?.project) return null
  const org = editor.tenant ?? 'org'
  const project = editor.project
  const previewUrl = typeof body?.previewUrl === 'string' ? body.previewUrl : ''
  const mode = body?.mode === 'local' ? 'local' : 'cloud'
  const localReachable =
    mode === 'local' && typeof body?.localDevOrigin === 'string'
      ? await probeLocalDevHealth(body.localDevOrigin)
      : undefined
  return { projectId: `${org}/${project}`, previewUrl, org, project, mode, localReachable }
}

export default defineHelper({})
