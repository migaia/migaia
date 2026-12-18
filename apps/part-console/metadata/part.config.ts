/**
 * Console metadata project configuration enabling shared `shadcn`, `graphics`, `layout`, `router`,
 * `studio`, and interchangeable state/query plugins with strict metadata-first enforcement and
 * declarative client bootstrap wiring.
 */
import { defineProjectConfig } from '@migaia/part-host'

export default defineProjectConfig({
  plugins: [
    'shadcn',
    'graphics',
    'layout',
    'router',
    'studio',
    'query-tanstack',
    'query-ahooks',
    'store-zustand',
    'form-mini',
    'form-rhf'
  ],
  router: 'react-router',
  strictMetadata: true,
  document: {
    titleTemplate: '%s(天枢)'
  },
  boot: {
    mirrors: [
      { resource: 'catalog.me', store: 'catalog', field: 'me', skipOnErrorResult: true },
      {
        resource: 'catalog.workspaces',
        store: 'catalog',
        field: 'workspaces',
        skipOnErrorResult: true
      },
      {
        resource: 'catalog.deletedWorkspaces',
        store: 'catalog',
        field: 'deletedWorkspaces',
        skipOnErrorResult: true
      },
      {
        resource: 'catalog.projects',
        store: 'catalog',
        field: 'projects',
        skipOnErrorResult: true
      },
      {
        resource: 'catalog.shelvedProjects',
        store: 'catalog',
        field: 'shelvedProjects',
        skipOnErrorResult: true
      },
      {
        resource: 'catalog.members',
        store: 'catalog',
        field: 'members',
        statusField: 'membersStatus',
        skipOnErrorResult: true
      },
      { resource: 'catalog.invites', store: 'catalog', field: 'invites', skipOnErrorResult: true },
      {
        resource: 'catalog.presets',
        store: 'catalog',
        field: 'presets',
        statusField: 'presetsStatus',
        skipOnErrorResult: true
      },
      {
        resource: 'catalog.governance',
        store: 'catalog',
        field: 'governance',
        skipOnErrorResult: true
      },
      {
        resource: 'catalog.materials',
        store: 'catalog',
        field: 'materials',
        statusField: 'materialsStatus',
        skipOnErrorResult: true
      },
      {
        resource: 'catalog.monorepoFiles',
        store: 'catalog',
        field: 'monorepoFiles',
        skipOnErrorResult: true
      },
      {
        resource: 'catalog.builds',
        store: 'catalog',
        field: 'builds',
        statusField: 'buildsStatus',
        skipOnErrorResult: true
      },
      {
        resource: 'catalog.outbox',
        store: 'catalog',
        field: 'outbox',
        statusField: 'outboxStatus',
        skipOnErrorResult: true
      },
      {
        resource: 'catalog.sessions',
        store: 'catalog',
        field: 'sessions',
        skipOnErrorResult: true
      },
      {
        resource: 'catalog.personalTokens',
        store: 'catalog',
        field: 'personalTokens',
        skipOnErrorResult: true
      },
      {
        resource: 'catalog.audit',
        store: 'catalog',
        field: 'audit',
        statusField: 'auditStatus',
        skipOnErrorResult: true
      },
      {
        resource: 'catalog.weekBuilds',
        store: 'catalog',
        field: 'weekBuilds',
        skipOnErrorResult: true
      },
      {
        resource: 'catalog.weekActivity',
        store: 'catalog',
        field: 'weekActivity',
        skipOnErrorResult: true
      },
      {
        resource: 'catalog.assets',
        store: 'catalog',
        field: 'assets',
        statusField: 'assetsStatus',
        skipOnErrorResult: true
      },
      {
        resource: 'catalog.history',
        store: 'catalog',
        field: 'history',
        statusField: 'historyStatus',
        skipOnErrorResult: true
      },
      {
        resource: 'catalog.projectMap',
        store: 'catalog',
        field: 'projectMap',
        skipOnErrorResult: true
      }
    ],
    hooks: [
      {
        helper: 'client-sync-boot',
        run: 'startConsoleClientSync',
        i18n: true,
        stores: ['session', 'ui', 'catalog'],
        readers: ['catalog'],
        exports: {
          orgSummary: { unit: 'resource:catalog', export: 'fetchOrgSummary' },
          workspaceMissing: { unit: 'resource:catalog', export: 'isWorkspaceMissing' },
          materialCenter: { unit: 'resource:catalog', export: 'fetchMaterialCenter' },
          projectIntegrations: { unit: 'resource:catalog', export: 'fetchProjectIntegrations' },
          platformIntegrations: { unit: 'resource:catalog', export: 'fetchPlatformIntegrations' },
          devSessions: { unit: 'resource:catalog', export: 'fetchDevSessions' },
          mapNode: { unit: 'resource:catalog', export: 'fetchMapNode' }
        }
      }
    ]
  }
})
