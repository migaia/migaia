/** Catalog reader keys each route scope refreshes on a route change (see `client-sync-route.ts`). */
import { defineHelper } from '@migaia/part-host'

/** Tenant-level catalog reader keys refreshed on tenant and platform routes. */
export const TENANT_READER_KEYS: readonly string[] = [
  'workspaces',
  'deletedWorkspaces',
  'projects',
  'shelvedProjects',
  'audit',
  'weekBuilds',
  'weekActivity',
  'members',
  'invites',
  'presets',
  'governance'
]

/** Profile page reader keys (a fixed set of three): mail outbox, sessions and personal tokens. */
export const PROFILE_READER_KEYS = ['outbox', 'sessions', 'personalTokens'] as const

export default defineHelper({})
