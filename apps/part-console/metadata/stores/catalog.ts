/** App-scoped catalog mirror store synced from `catalog` resource reads and SPA location. */
import { defineStore } from '@migaia/part-host'

/** Initial mirrored catalog read state and active pathname. */
export const initialCatalog = {
  currentPath: typeof globalThis.location === 'object' ? globalThis.location.pathname : '/',
  me: null as unknown,
  workspaces: [] as readonly unknown[],
  copyTargetWorkspaces: [] as readonly unknown[],
  projects: [] as readonly unknown[],
  shelvedProjects: [] as readonly unknown[],
  /** Deleted workspaces of the open organization that this account may restore. */
  deletedWorkspaces: [] as readonly unknown[],
  members: [] as readonly unknown[],
  presets: [] as readonly unknown[],
  /** Plugins a preset may enable, grouped by purpose. */
  presetPluginGroups: [] as readonly unknown[],
  /** Plugins and release checks a policy may name; null until a materials page asked. */
  policyOptions: null as unknown,
  governance: [] as readonly unknown[],
  materials: [] as readonly unknown[],
  /** Root files of the open monorepo workspace (`{ path, text }`), empty for a plain one. */
  monorepoFiles: [] as readonly unknown[],
  builds: [] as readonly unknown[],
  outbox: [] as readonly unknown[],
  sessions: [] as readonly unknown[],
  personalTokens: [] as readonly unknown[],
  audit: [] as readonly unknown[],
  /** Organization build audit entries of the last seven days (overview builds stat). */
  weekBuilds: [] as readonly unknown[],
  /** Organization audit entries of the last seven days (overview activity stat). */
  weekActivity: [] as readonly unknown[],
  projectMap: null as unknown,
  nodeDetail: null as unknown,
  materialCenter: null as unknown,
  projectIntegrations: null as unknown,
  platformIntegrations: null as unknown,
  orgSummary: null as unknown,
  /** Path whose workspace the service does not know; empty when the open page's workspace exists. */
  missingWorkspace: '',
  devSessions: null as unknown,
  assets: [] as readonly unknown[],
  history: [] as readonly unknown[],
  buildsStatus: 'idle',
  membersStatus: 'idle',
  presetsStatus: 'idle',
  materialsStatus: 'idle',
  outboxStatus: 'idle',
  auditStatus: 'idle',
  assetsStatus: 'idle',
  historyStatus: 'idle'
}

export default defineStore({ initial: 'initialCatalog', scope: 'app' })
