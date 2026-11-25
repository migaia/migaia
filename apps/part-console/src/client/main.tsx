/**
 * Minimal React root bootstrap for `apps/part-console`: contains zero hand-written UI markup or
 * business logic — mounts the metadata-generated `App` from `../generated/app.tsx`.
 */
import { createRoot } from 'react-dom/client'
import { App } from '../generated/app.tsx'
import { CONSOLE_ROOT_ID } from '../text.ts'

/** Mount container element rendered by the console HTML shell. */
const container = document.getElementById(CONSOLE_ROOT_ID)
if (container !== null) {
  createRoot(container).render(<App />)
}
