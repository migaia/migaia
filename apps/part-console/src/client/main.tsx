/**
 * Minimal React root bootstrap for `apps/part-console`: mounts the metadata-generated `App` and
 * starts the client runtime sync bridge.
 */
import { ROUTER_RUNTIME_READY } from './router-init.ts'
import { createRoot } from 'react-dom/client'
import { startConsoleClientSync } from '../client-sync.ts'
import { startDevAutoReload } from '../dev-reload.ts'
import { App } from '../generated/app.tsx'
import { CONSOLE_ROOT_ID } from '../text.ts'

void ROUTER_RUNTIME_READY
startConsoleClientSync()
startDevAutoReload()

const container = document.getElementById(CONSOLE_ROOT_ID)
if (container !== null) createRoot(container).render(<App />)
