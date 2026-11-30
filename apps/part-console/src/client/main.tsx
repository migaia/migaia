/**
 * Minimal React root bootstrap for `apps/part-console`: mounts the metadata-generated `App` and
 * boots metadata-owned client sync & dev-reload helpers.
 */
import { ROUTER_RUNTIME_READY } from './router-init.ts'
import { createRoot } from 'react-dom/client'
import { startConsoleClientSync } from '../../metadata/helpers/client-sync-boot.ts'
import { startDevAutoReload } from '../../metadata/helpers/dev-reload.ts'
import {
  fetchDevSessions,
  fetchMapNode,
  fetchMaterialCenter,
  fetchOrgSummary,
  fetchPlatformIntegrations,
  fetchProjectIntegrations
} from '../../metadata/resources/catalog.ts'
import { App } from '../generated/app.tsx'
import {
  i18n,
  read_catalog_audit,
  read_catalog_builds,
  read_catalog_governance,
  read_catalog_materials,
  read_catalog_me,
  read_catalog_members,
  read_catalog_outbox,
  read_catalog_presets,
  read_catalog_projectMap,
  read_catalog_projects,
  read_catalog_workspaces,
  store_catalog,
  store_session,
  store_ui
} from '../generated/wiring.ts'
import { CONSOLE_CONFIG_ID, CONSOLE_ROOT_ID, DEV_VERSION_PATH } from '../text.ts'

void ROUTER_RUNTIME_READY
startConsoleClientSync({
  i18n,
  session: store_session as never,
  ui: store_ui as never,
  catalog: store_catalog as never,
  readers: {
    me: read_catalog_me,
    workspaces: read_catalog_workspaces,
    projects: read_catalog_projects,
    members: read_catalog_members,
    presets: read_catalog_presets,
    governance: read_catalog_governance,
    materials: read_catalog_materials,
    builds: read_catalog_builds,
    outbox: read_catalog_outbox,
    audit: read_catalog_audit,
    projectMap: read_catalog_projectMap
  },
  fetchers: {
    orgSummary: fetchOrgSummary,
    materialCenter: fetchMaterialCenter,
    projectIntegrations: fetchProjectIntegrations,
    platformIntegrations: fetchPlatformIntegrations,
    devSessions: fetchDevSessions,
    mapNode: fetchMapNode
  }
})
startDevAutoReload(CONSOLE_CONFIG_ID, DEV_VERSION_PATH)

const container = document.getElementById(CONSOLE_ROOT_ID)
if (container !== null) createRoot(container).render(<App />)
