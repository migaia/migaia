/**
 * Minimal React root bootstrap for `apps/part-editor` (Self-Hosted Studio): contains zero
 * hand-written UI markup or business logic — mounts the metadata-generated `App` from
 * `../generated/app.tsx`.
 */
import { createRoot } from 'react-dom/client'
import { App } from '../generated/app.tsx'
import { i18n } from '../generated/wiring.ts'
import { LOCALE_STORAGE_KEY } from '../text.ts'

/**
 * Resolves initial UI locale from `?lang=`, `localStorage`, or browser language before first
 * render.
 */
function detectLocale(): 'en' | 'zh' {
  try {
    const param = new URLSearchParams(window.location.search).get('lang')
    if (param === 'en' || param === 'zh') {
      localStorage.setItem(LOCALE_STORAGE_KEY, param)
      localStorage.setItem('tianshu:locale', param)
      return param
    }
    const saved = localStorage.getItem(LOCALE_STORAGE_KEY) ?? localStorage.getItem('tianshu:locale')
    if (saved === 'en' || saved === 'zh') return saved
  } catch {
    // Fall back to navigator language.
  }
  return navigator.language.toLowerCase().startsWith('zh') ? 'zh' : 'en'
}

/** Sync i18n runtime locale before mounting so `$t` bindings match on first paint. */
const initialLocale = detectLocale()
i18n.setLocale(initialLocale)
document.documentElement.lang = initialLocale === 'zh' ? 'zh-CN' : 'en'

/** Mount container element rendered by the editor HTML shell. */
const container = document.getElementById('app')
if (container !== null) {
  /** Base path matching standalone `/`, `/studio`, or scoped `/t/:tenant/w/:workspace/p/:project/e`. */
  const path = window.location.pathname
  if (path === '/launch') {
    createRoot(container).render(
      <div
        data-testid="editor-launching"
        className="flex h-screen w-screen items-center justify-center bg-background text-xs text-muted-foreground"
      >
        {initialLocale === 'zh' ? '正在打开编辑器…' : 'Opening editor…'}
      </div>
    )
  } else {
    const basepath = path.startsWith('/studio')
      ? '/studio'
      : path.startsWith('/t/') && path.endsWith('/e')
        ? path
        : '/'
    createRoot(container).render(<App basepath={basepath} />)
  }
}
