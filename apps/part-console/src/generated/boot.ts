// GENERATED from scanned project metadata by codegen-console.ts. Do not edit.
import { startConsoleClientSync } from '../../metadata/helpers/client-sync-boot.ts'
import { startDevAutoReload } from '../../metadata/helpers/dev-reload.ts'
import {
  fetchOrgSummary,
  fetchMaterialCenter,
  fetchProjectIntegrations,
  fetchPlatformIntegrations,
  fetchDevSessions,
  fetchMapNode
} from '../../metadata/resources/catalog.ts'
import {
  i18n,
  read_catalog_me,
  read_catalog_workspaces,
  read_catalog_projects,
  read_catalog_members,
  read_catalog_presets,
  read_catalog_governance,
  read_catalog_materials,
  read_catalog_builds,
  read_catalog_outbox,
  read_catalog_audit,
  read_catalog_projectMap,
  store_catalog,
  store_session,
  store_ui
} from './wiring.ts'
import { CONSOLE_CONFIG_ID, DEV_VERSION_PATH } from '../text.ts'

/** Boots metadata-owned Console client sync and dev auto-reload from generated wiring. */
export function bootConsole(): void {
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
}
