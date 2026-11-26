/**
 * Minimal React root bootstrap for `apps/part-editor` (Self-Hosted Studio): contains zero
 * hand-written UI markup or business logic — mounts the metadata-generated `App` from
 * `../generated/app.tsx`.
 */
import { createRoot } from 'react-dom/client'
import { App } from '../generated/app.tsx'

/** Mount container element rendered by the editor HTML shell. */
const container = document.getElementById('app')
if (container !== null) {
  /** Base path matching standalone `/`, `/studio`, or scoped `/t/:tenant/w/:workspace/p/:project/e`. */
  const path = window.location.pathname
  const basepath = path.startsWith('/studio')
    ? '/studio'
    : path.startsWith('/t/') && path.endsWith('/e')
      ? path
      : '/'
  createRoot(container).render(<App basepath={basepath} />)
}
