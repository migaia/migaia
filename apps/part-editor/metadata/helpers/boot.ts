/** Browser preference detection and ticket-session fallback extracted from `effects/load-studio.ts`. */
import { defineHelper } from '@migaia/part-host'
import type { IStudioThemeMode } from '../stores/ui.ts'

/** Storage key for persisted theme preference. */
const THEME_KEY = 'tianshu:editor-theme'
/** Storage key for persisted locale preference. */
const LOCALE_KEY = 'tianshu:editor-locale'

/** Reads persisted or browser-default locale (`zh` when browser language starts with `zh`). */
export function detectInitialLocale(): 'en' | 'zh' {
  try {
    const saved = typeof localStorage !== 'undefined' ? localStorage.getItem(LOCALE_KEY) : null
    if (saved === 'en' || saved === 'zh') return saved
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

/** Loads authenticated ticket-path session info from `GET /api/session` when no dev server runs. */
export async function loadTicketSession(): Promise<{
  readonly projectId: string
  readonly previewUrl: string
  readonly org: string
  readonly project: string
} | null> {
  if (typeof fetch !== 'function') return null
  const res = await fetch('/api/session', { credentials: 'same-origin' }).catch(() => undefined)
  if (res === undefined || !res.ok) return null
  const body = (await res.json().catch(() => undefined)) as
    | {
        readonly editor?: {
          readonly tenant?: string
          readonly workspace?: string
          readonly project?: string
        }
        readonly previewUrl?: string | null
      }
    | undefined
  const editor = body?.editor
  if (!editor?.project) return null
  const org = editor.tenant ?? 'tenant'
  const project = editor.project
  const previewUrl = typeof body?.previewUrl === 'string' ? body.previewUrl : ''
  return { projectId: `${org}/${project}`, previewUrl, org, project }
}

export default defineHelper({})
