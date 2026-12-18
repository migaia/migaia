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
      { resource: 'account.me', store: 'catalog', field: 'me', skipOnErrorResult: true },
      {
        resource: 'organization.workspaces',
        store: 'catalog',
        field: 'workspaces',
        skipOnErrorResult: true
      },
      {
        resource: 'organization.deletedWorkspaces',
        store: 'catalog',
        field: 'deletedWorkspaces',
        skipOnErrorResult: true
      },
      {
        resource: 'projects.projects',
        store: 'catalog',
        field: 'projects',
        skipOnErrorResult: true
      },
      {
        resource: 'projects.shelvedProjects',
        store: 'catalog',
        field: 'shelvedProjects',
        skipOnErrorResult: true
      },
      {
        resource: 'organization.members',
        store: 'catalog',
        field: 'members',
        statusField: 'membersStatus',
        skipOnErrorResult: true
      },
      {
        resource: 'organization.invites',
        store: 'catalog',
        field: 'invites',
        skipOnErrorResult: true
      },
      {
        resource: 'governance.presets',
        store: 'catalog',
        field: 'presets',
        statusField: 'presetsStatus',
        skipOnErrorResult: true
      },
      {
        resource: 'governance.presetPlugins',
        store: 'catalog',
        field: 'presetPluginGroups',
        skipOnErrorResult: true
      },
      {
        resource: 'governance.policyOptions',
        store: 'catalog',
        field: 'policyOptions',
        skipOnErrorResult: true
      },
      {
        resource: 'governance.governance',
        store: 'catalog',
        field: 'governance',
        skipOnErrorResult: true
      },
      {
        resource: 'governance.materials',
        store: 'catalog',
        field: 'materials',
        statusField: 'materialsStatus',
        skipOnErrorResult: true
      },
      {
        resource: 'governance.monorepoFiles',
        store: 'catalog',
        field: 'monorepoFiles',
        skipOnErrorResult: true
      },
      {
        resource: 'delivery.builds',
        store: 'catalog',
        field: 'builds',
        statusField: 'buildsStatus',
        skipOnErrorResult: true
      },
      {
        resource: 'account.outbox',
        store: 'catalog',
        field: 'outbox',
        statusField: 'outboxStatus',
        skipOnErrorResult: true
      },
      {
        resource: 'account.sessions',
        store: 'catalog',
        field: 'sessions',
        skipOnErrorResult: true
      },
      {
        resource: 'account.personalTokens',
        store: 'catalog',
        field: 'personalTokens',
        skipOnErrorResult: true
      },
      {
        resource: 'organization.audit',
        store: 'catalog',
        field: 'audit',
        statusField: 'auditStatus',
        skipOnErrorResult: true
      },
      {
        resource: 'organization.weekBuilds',
        store: 'catalog',
        field: 'weekBuilds',
        skipOnErrorResult: true
      },
      {
        resource: 'organization.weekActivity',
        store: 'catalog',
        field: 'weekActivity',
        skipOnErrorResult: true
      },
      {
        resource: 'delivery.assets',
        store: 'catalog',
        field: 'assets',
        statusField: 'assetsStatus',
        skipOnErrorResult: true
      },
      {
        resource: 'delivery.history',
        store: 'catalog',
        field: 'history',
        statusField: 'historyStatus',
        skipOnErrorResult: true
      },
      {
        resource: 'projects.projectMap',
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
        readers: ['account', 'organization', 'projects', 'governance', 'delivery'],
        exports: {
          orgSummary: { unit: 'resource:governance', export: 'fetchOrgSummary' },
          workspaceMissing: { unit: 'resource:organization', export: 'isWorkspaceMissing' },
          materialCenter: { unit: 'resource:projects', export: 'fetchMaterialCenter' },
          projectIntegrations: { unit: 'resource:projects', export: 'fetchProjectIntegrations' },
          platformIntegrations: {
            unit: 'resource:governance',
            export: 'fetchPlatformIntegrations'
          },
          devSessions: { unit: 'resource:projects', export: 'fetchDevSessions' },
          mapNode: { unit: 'resource:projects', export: 'fetchMapNode' }
        }
      }
    ]
  }
})
