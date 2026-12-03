/**
 * Minimal React root bootstrap for `apps/part-console`: mounts the metadata-generated `App` and
 * calls generated `bootApp()` with zero hand-written business logic.
 */
import { ROUTER_RUNTIME_READY } from './router-init.ts'
import { createRoot } from 'react-dom/client'
import { App } from '../generated/app.tsx'
import { bootApp } from '../generated/boot.ts'
import { CONSOLE_ROOT_ID } from '../text.ts'

void ROUTER_RUNTIME_READY
bootApp()

/** Mount container element rendered by the Console HTML shell. */
const container = document.getElementById(CONSOLE_ROOT_ID)
if (container !== null) createRoot(container).render(<App />)
