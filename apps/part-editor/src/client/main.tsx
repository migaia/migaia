/**
 * Minimal React root bootstrap for `apps/part-editor` (Self-Hosted Studio): contains zero
 * hand-written UI markup or business logic — mounts the metadata-generated `App` from
 * `../generated/app.tsx`.
 */
import { createRoot } from 'react-dom/client'
import { detectLocalePreference } from '@migaia/part-plugin-dom'
import { App } from '../generated/app.tsx'
import { i18n } from '../generated/wiring.ts'
import { editorBasepath, LOCALE_STORAGE_KEY, OPENING_EDITOR_TEXT } from '../text.ts'

/** Sync i18n runtime locale and `<html lang>` before mounting so `$t` bindings match on first paint. */
const initialLocale = detectLocalePreference({
  supported: ['en', 'zh'] as const,
  defaultLocale: 'en',
  queryParam: 'lang',
  storageKeys: [LOCALE_STORAGE_KEY, 'tianshu:locale']
})
i18n.setLocale(initialLocale)

/** Mount container element rendered by the editor HTML shell. */
const container = document.getElementById('app')
if (container !== null) {
  /** Current path; the app mounts under the base `editorBasepath` gives for it. */
  const path = window.location.pathname
  if (path === '/launch') {
    container.dataset.testid = 'editor-launching'
    container.className =
      'flex h-screen w-screen items-center justify-center bg-background text-xs text-muted-foreground'
    container.textContent = OPENING_EDITOR_TEXT[initialLocale]
  } else {
    createRoot(container).render(<App basepath={editorBasepath(path)} />)
  }
}
