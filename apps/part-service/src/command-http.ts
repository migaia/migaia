import type { IOpenApiRoute } from './openapi.ts'
import type { CommandLevel, ICommandRequirement } from '@migaia/part-contract/commands'
import type { ICommandScope } from './commands/context.ts'
import type { CommandEngine, ICommandAnswer, IPermissionGate } from './commands/engine.ts'
import type { CommandLister } from './commands/misc.ts'
import { CatalogFailure, Code, failureBody, isCatalogFailure } from './failure.ts'
import type { IResolvedPrincipal } from './identity/types.ts'
import type { CatalogStore } from './store.ts'
import { IdentityHeader } from './text.ts'

/** Options of a principal resolution: whether a session slides, and the connection address. */
export type IPrincipalOptions = { readonly slide?: boolean; readonly address?: string }

/** Identity's single entry for credentials. */
export type IPrincipalSource = {
  principalOf(request: Request, options?: IPrincipalOptions): Promise<IResolvedPrincipal>
}

/** Credential kinds a byte route can accept. */
export const ByteCredential = {
  consoleSession: 'consoleSession',
  editorSession: 'editorSession',
  personalToken: 'personalToken',
  agentToken: 'agentToken'
} as const
export type ByteCredential = keyof typeof ByteCredential

/** Context of one byte route call. */
export type IByteContext = {
  readonly store: CatalogStore
  readonly principal: IResolvedPrincipal
  readonly params: Readonly<Record<string, string>>
  readonly request: Request
  readonly now: () => string
}

/** One byte route handler; the exit already checked credential kind and the route requirement. */
export type IByteHandler = (context: IByteContext) => Promise<Response>

/** Byte route handlers by route id. */
export type IByteHandlers = Readonly<Partial<Record<ByteRouteId, IByteHandler>>>

/** Ids of every byte and delivery HTTP route; handlers attach by id. */
export const ByteRouteId = {
  assetUpload: 'assetUpload',
  assetRead: 'assetRead',
  publicAsset: 'publicAsset',
  avatarUpload: 'avatarUpload',
  avatarRead: 'avatarRead',
  /** Project source tree listing & incremental delta (`GET .../tree`). */
  treeRead: 'treeRead',
  /** Project source tree content-addressed blob (`GET .../tree/blobs/:hash`). */
  treeBlobRead: 'treeBlobRead',
  /** Project source tree optimistic push (`PUT .../tree`). */
  treePush: 'treePush',
  /** Server-side read-only cached project relationship map (`GET .../map`). */
  projectMap: 'projectMap',
  projectMapNode: 'projectMapNode',
  platformIntegrationsList: 'platformIntegrationsList',
  platformIntegrationUpdate: 'platformIntegrationUpdate',
  projectIntegrationsList: 'projectIntegrationsList',
  projectIntegrationMutate: 'projectIntegrationMutate',
  materialCenterList: 'materialCenterList',
  materialCenterDetail: 'materialCenterDetail',
  /** Read-only MCP endpoint of the project (`POST .../mcp`). */
  projectMcp: 'projectMcp',
  /** Focus a person pointed the project's agent at (`GET .../agent/focus`). */
  agentFocusRead: 'agentFocusRead',
  /** Point the project's agent at an address (`POST .../agent/focus`). */
  agentFocusSet: 'agentFocusSet',
  /** Recent MCP calls of the project's agent after a cursor (`GET .../agent/activity`). */
  agentActivityRead: 'agentActivityRead',
  /** Latest revisions with their author kind (`GET .../tree/changes`). */
  treeChanges: 'treeChanges',
  /** Commit a revision giving back what one revision changed (`POST .../tree/undo`). */
  treeUndo: 'treeUndo',
  /** Page and selection a person views, for the agent (`POST .../agent/viewing`). */
  agentViewingSet: 'agentViewingSet',
  /** One problem the project's preview reported (`POST .../preview/problem`). */
  previewProblemReport: 'previewProblemReport',
  /** Problems the project's preview reported after a cursor (`GET .../preview/problems`). */
  previewProblemsRead: 'previewProblemsRead',
  /** Atomic project copy (`POST .../copy`). */
  projectCopy: 'projectCopy',
  /** Isolated project build listing (`GET .../builds`). */
  buildsList: 'buildsList',
  /** Queue one isolated project build (`POST .../builds`). */
  buildCreate: 'buildCreate',
  /** Publish a succeeded build to an environment (`POST .../env/:env/publish`). */
  envPublish: 'envPublish',
  /** Build and publish one environment (`PUT .../env/:env`). */
  envPutPublish: 'envPutPublish',
  /** Promote one environment pointer to another (`POST .../env/:env/promote`). */
  envPromote: 'envPromote',
  /** Roll back an environment to its previous build (`POST .../env/:env/rollback`). */
  envRollback: 'envRollback',
  /** Read an environment's published delivery artifact (`GET .../env/:env/artifact`). */
  envArtifactRead: 'envArtifactRead',
  /** Serve an environment's built static app root (`GET .../envs/:env`). */
  envSiteRead: 'envSiteRead',
  /** Serve an environment's built static app asset (`GET .../envs/:env/*`). */
  envSiteAssetRead: 'envSiteAssetRead',
  /** Enqueue and optionally publish a project build (`POST /t/:t/w/:w/cmd/build.enqueue`). */
  buildEnqueueCmd: 'buildEnqueueCmd',
  /** Ask for approval of a release (`POST /t/:t/w/:w/cmd/delivery.requestApproval`). */
  deliveryRequestApprovalCmd: 'deliveryRequestApprovalCmd',
  /** Approve or refuse a release (`POST /t/:t/w/:w/cmd/delivery.decideApproval`). */
  deliveryDecideApprovalCmd: 'deliveryDecideApprovalCmd',
  /**
   * Create a tenant- or workspace-scoped material library (`POST
   * /t/:tenant/w/:workspace/libraries`).
   */
  libraryCreate: 'libraryCreate',
  /** Resolve and read a visible material library tree (`GET .../p/:project/libs/:lib`). */
  libraryRead: 'libraryRead',
  /** Tenant-visible versioned presets (`GET /t/:tenant/presets`). */
  presetList: 'presetList',
  /** Create a tenant versioned preset (`POST /t/:tenant/presets`). */
  presetCreate: 'presetCreate',
  /** Console command alias for listing presets (`POST /t/:tenant/cmd/preset.list`). */
  presetListCmd: 'presetListCmd',
  /** Console command alias for creating presets (`POST /t/:tenant/cmd/preset.create`). */
  presetCreateCmd: 'presetCreateCmd',
  /** Plugins a preset may enable (`POST /t/:tenant/cmd/preset.plugins`). */
  presetPluginsCmd: 'presetPluginsCmd',
  /** Plugins and checks a policy may hold (`POST /t/:tenant/cmd/policy.options`). */
  policyOptionsCmd: 'policyOptionsCmd',
  /** Edits a tenant preset (`POST /t/:tenant/cmd/preset.update`). */
  presetUpdateCmd: 'presetUpdateCmd',
  /** Edits a workspace preset (`POST /t/:t/w/:w/cmd/preset.update`). */
  workspacePresetUpdateCmd: 'workspacePresetUpdateCmd',
  /** Presets visible in one workspace (`GET /t/:tenant/w/:workspace/presets`). */
  workspacePresetList: 'workspacePresetList',
  /** Create a workspace versioned preset (`POST /t/:tenant/w/:workspace/presets`). */
  workspacePresetCreate: 'workspacePresetCreate',
  /** Console alias for listing workspace presets (`POST /t/:t/w/:w/cmd/preset.list`). */
  workspacePresetListCmd: 'workspacePresetListCmd',
  /** Console alias for creating workspace presets (`POST /t/:t/w/:w/cmd/preset.create`). */
  workspacePresetCreateCmd: 'workspacePresetCreateCmd',
  /** Root files of a monorepo workspace (`GET /t/:tenant/w/:workspace/monorepo`). */
  workspaceMonorepoRead: 'workspaceMonorepoRead',
  /**
   * Console command alias for listing builds (`POST
   * /t/:tenant/w/:workspace/cmd/delivery.listBuilds`).
   */
  deliveryListBuildsCmd: 'deliveryListBuildsCmd',
  /**
   * Tenant-level console command alias for listing audit entries (`POST
   * /t/:tenant/cmd/audit.list`).
   */
  auditListTenantCmd: 'auditListTenantCmd',
  /** Lists persisted three-tier governance assets (`POST /t/:tenant/cmd/governance.list`). */
  governanceListCmd: 'governanceListCmd',
  /**
   * Validates and persists one `defineXXX` governance asset (`POST
   * /t/:tenant/cmd/governance.upsert`).
   */
  governanceUpsertCmd: 'governanceUpsertCmd',
  /** Bumps version and ships one governance asset (`POST /t/:tenant/cmd/governance.ship`). */
  governanceShipCmd: 'governanceShipCmd',
  /** Deletes one persisted governance asset (`POST /t/:tenant/cmd/governance.delete`). */
  governanceDeleteCmd: 'governanceDeleteCmd',
  /** Syncs upstream Org/Workspace governance assets into an existing project tree. */
  governanceSyncCmd: 'governanceSyncCmd',
  /** Computes org-level governance KPIs and 19-kind material inheritance matrix. */
  governanceOrgSummaryCmd: 'governanceOrgSummaryCmd',
  /** Inspects a metadata unit TypeScript source on the server via `oxc`. */
  governanceInspectSourceCmd: 'governanceInspectSourceCmd',
  /** Applies real preset scaffold options (`package.json`, `themes/*`) to a project tree. */
  projectApplyScaffoldCmd: 'projectApplyScaffoldCmd',
  /** Mints a short-lived one-time CLI link authorization code for a project. */
  linkMintCodeCmd: 'linkMintCodeCmd',
  /** Publicly redeems a one-time CLI link authorization code (`POST /link/redeem`). */
  linkRedeem: 'linkRedeem',
  /** Registers or heartbeats a per-project, per-user local dev-server session. */
  devSessionRegister: 'devSessionRegister',
  /** Lists active per-project local dev-server sessions. */
  devSessionList: 'devSessionList',
  /** Unregisters the calling user's local dev-server session for a project. */
  devSessionRemove: 'devSessionRemove'
} as const
export type ByteRouteId = keyof typeof ByteRouteId

/** Scope-level permission requirement checked by `#checkByte`. */
type IByteAccessSpec =
  | 'read'
  | 'write'
  | { readonly kind: 'release' }
  | { readonly kind: 'tenant'; readonly role: 'member' | 'admin' }
  | { readonly kind: 'workspace'; readonly access: 'read' | 'admin' }

/** Static description of one byte or delivery route. */
type IByteRouteSpec = {
  readonly id: ByteRouteId
  readonly method: 'GET' | 'PUT' | 'POST' | 'DELETE'
  /** Segment pattern; `:name` captures one segment. */
  readonly pattern: readonly string[]
  /** Accepted credentials; `public` reads no credential at all. */
  readonly accepts: readonly ByteCredential[] | 'public'
  /** A request without any credential reaches the handler (which decides, e.g. public reads). */
  readonly anonymous?: true
  /** Scope requirement checked by identity, when the route has one. */
  readonly access?: IByteAccessSpec
  /** True for read routes whose gate check omits `scope.command` so read-only tokens pass. */
  readonly readOnly?: true
  /** True for `/cmd/...` aliases dispatched ahead of the contract command engine when attached. */
  readonly commandAlias?: true
}

/** Project byte route prefix pattern. */
const PROJECT = ['t', ':tenant', 'w', ':workspace', 'p', ':project'] as const

/** Writers of project bytes (`partom publish` uses a personal token). */
const WRITERS = [ByteCredential.consoleSession, ByteCredential.personalToken] as const
/** Writers of delivery routes (tree sync, builds, environment pointers). */
const DELIVERY_WRITERS = [
  ByteCredential.consoleSession,
  ByteCredential.personalToken,
  ByteCredential.agentToken
] as const
/** Readers of tenant-scoped delivery resources. */
const TENANT_READERS = [
  ByteCredential.consoleSession,
  ByteCredential.personalToken,
  ByteCredential.agentToken
] as const
/** Readers of draft bytes. */
const READERS = [
  ByteCredential.consoleSession,
  ByteCredential.personalToken,
  ByteCredential.agentToken,
  ByteCredential.editorSession
] as const

/** Every byte and delivery route; a fixed table, so matching is O(1) per request. */
const BYTE_ROUTES: readonly IByteRouteSpec[] = [
  {
    id: 'assetUpload',
    method: 'PUT',
    pattern: [...PROJECT, 'assets', ':hash'],
    accepts: WRITERS,
    access: 'write'
  },
  {
    id: 'assetRead',
    method: 'GET',
    pattern: [...PROJECT, 'assets', ':hash'],
    accepts: READERS,
    access: 'read'
  },
  {
    id: 'publicAsset',
    method: 'GET',
    pattern: ['public', 't', ':tenant', 'a', ':hash'],
    accepts: 'public'
  },
  {
    id: 'avatarUpload',
    method: 'PUT',
    pattern: ['me', 'avatar', ':hash'],
    accepts: [ByteCredential.consoleSession]
  },
  {
    id: 'avatarRead',
    method: 'GET',
    pattern: ['avatars', ':user', ':hash'],
    accepts: [ByteCredential.consoleSession, ByteCredential.editorSession]
  },
  {
    id: 'treeRead',
    method: 'GET',
    pattern: [...PROJECT, 'tree'],
    accepts: READERS,
    access: 'read'
  },
  {
    id: 'treeBlobRead',
    method: 'GET',
    pattern: [...PROJECT, 'tree', 'blobs', ':hash'],
    accepts: READERS,
    access: 'read'
  },
  {
    id: 'treePush',
    method: 'PUT',
    pattern: [...PROJECT, 'tree'],
    accepts: [...DELIVERY_WRITERS, ByteCredential.editorSession],
    access: 'write'
  },
  {
    id: 'treeChanges',
    method: 'GET',
    pattern: [...PROJECT, 'tree', 'changes'],
    accepts: READERS,
    access: 'read',
    readOnly: true
  },
  {
    id: 'treeUndo',
    method: 'POST',
    pattern: [...PROJECT, 'tree', 'undo'],
    accepts: [...DELIVERY_WRITERS, ByteCredential.editorSession],
    access: 'write'
  },
  {
    id: 'projectMap',
    method: 'GET',
    pattern: [...PROJECT, 'map'],
    accepts: READERS,
    access: 'read',
    readOnly: true
  },
  {
    id: 'projectMapNode',
    method: 'GET',
    pattern: [...PROJECT, 'map', 'node'],
    accepts: READERS,
    access: 'read',
    readOnly: true
  },
  {
    id: 'platformIntegrationsList',
    method: 'GET',
    pattern: ['platform', 'integrations'],
    accepts: TENANT_READERS,
    readOnly: true
  },
  {
    id: 'platformIntegrationUpdate',
    method: 'PUT',
    pattern: ['platform', 'integrations', ':id'],
    accepts: WRITERS
  },
  {
    id: 'projectIntegrationsList',
    method: 'GET',
    pattern: [...PROJECT, 'integrations'],
    accepts: READERS,
    access: 'read',
    readOnly: true
  },
  {
    id: 'projectIntegrationMutate',
    method: 'POST',
    pattern: [...PROJECT, 'integrations'],
    accepts: WRITERS,
    access: 'write'
  },
  {
    id: 'materialCenterList',
    method: 'GET',
    pattern: [...PROJECT, 'material-center'],
    accepts: READERS,
    access: 'read',
    readOnly: true
  },
  {
    id: 'materialCenterDetail',
    method: 'GET',
    pattern: [...PROJECT, 'material-center', 'detail'],
    accepts: READERS,
    access: 'read',
    readOnly: true
  },
  {
    id: 'projectMcp',
    method: 'POST',
    pattern: [...PROJECT, 'mcp'],
    accepts: READERS,
    access: 'read',
    readOnly: true
  },
  {
    id: 'agentFocusRead',
    method: 'GET',
    pattern: [...PROJECT, 'agent', 'focus'],
    accepts: READERS,
    access: 'read',
    readOnly: true
  },
  {
    // Pointing the agent changes no project content, so any reader may do it.
    id: 'agentFocusSet',
    method: 'POST',
    pattern: [...PROJECT, 'agent', 'focus'],
    accepts: READERS,
    access: 'read',
    readOnly: true
  },
  {
    id: 'agentActivityRead',
    method: 'GET',
    pattern: [...PROJECT, 'agent', 'activity'],
    accepts: READERS,
    access: 'read',
    readOnly: true
  },
  {
    // Like the focus: what a person views changes no project content.
    id: 'agentViewingSet',
    method: 'POST',
    pattern: [...PROJECT, 'agent', 'viewing'],
    accepts: READERS,
    access: 'read',
    readOnly: true
  },
  {
    // A preview problem is a note for the agent, not project content; any reader's preview sends it.
    id: 'previewProblemReport',
    method: 'POST',
    pattern: [...PROJECT, 'preview', 'problem'],
    accepts: READERS,
    access: 'read',
    readOnly: true
  },
  {
    id: 'previewProblemsRead',
    method: 'GET',
    pattern: [...PROJECT, 'preview', 'problems'],
    accepts: READERS,
    access: 'read',
    readOnly: true
  },
  {
    id: 'projectCopy',
    method: 'POST',
    pattern: [...PROJECT, 'copy'],
    accepts: WRITERS,
    access: 'read'
  },
  {
    id: 'buildsList',
    method: 'GET',
    pattern: [...PROJECT, 'builds'],
    accepts: READERS,
    access: 'read',
    readOnly: true
  },
  {
    id: 'buildCreate',
    method: 'POST',
    pattern: [...PROJECT, 'builds'],
    accepts: DELIVERY_WRITERS,
    access: 'write'
  },
  {
    id: 'envPublish',
    method: 'POST',
    pattern: [...PROJECT, 'env', ':env', 'publish'],
    accepts: DELIVERY_WRITERS,
    access: { kind: 'release' }
  },
  {
    id: 'envPutPublish',
    method: 'PUT',
    pattern: [...PROJECT, 'env', ':env'],
    accepts: DELIVERY_WRITERS,
    access: { kind: 'release' }
  },
  {
    id: 'envPromote',
    method: 'POST',
    pattern: [...PROJECT, 'env', ':env', 'promote'],
    accepts: DELIVERY_WRITERS,
    access: { kind: 'release' }
  },
  {
    id: 'envRollback',
    method: 'POST',
    pattern: [...PROJECT, 'env', ':env', 'rollback'],
    accepts: DELIVERY_WRITERS,
    access: { kind: 'release' }
  },
  {
    id: 'envArtifactRead',
    method: 'GET',
    pattern: [...PROJECT, 'env', ':env', 'artifact'],
    accepts: TENANT_READERS,
    anonymous: true
  },
  {
    id: 'envSiteRead',
    method: 'GET',
    pattern: [...PROJECT, 'envs', ':env'],
    accepts: READERS,
    anonymous: true
  },
  {
    id: 'envSiteAssetRead',
    method: 'GET',
    pattern: [...PROJECT, 'envs', ':env', '*'],
    accepts: READERS,
    anonymous: true
  },
  {
    id: 'libraryCreate',
    method: 'POST',
    pattern: ['t', ':tenant', 'w', ':workspace', 'libraries'],
    accepts: WRITERS
  },
  {
    id: 'libraryRead',
    method: 'GET',
    pattern: [...PROJECT, 'libs', ':lib'],
    accepts: READERS,
    access: 'read',
    readOnly: true
  },
  {
    id: 'presetList',
    method: 'GET',
    pattern: ['t', ':tenant', 'presets'],
    accepts: TENANT_READERS,
    access: { kind: 'tenant', role: 'member' },
    readOnly: true
  },
  {
    id: 'presetCreate',
    method: 'POST',
    pattern: ['t', ':tenant', 'presets'],
    accepts: WRITERS,
    access: { kind: 'tenant', role: 'admin' }
  },
  {
    id: 'presetListCmd',
    method: 'POST',
    pattern: ['t', ':tenant', 'cmd', 'preset.list'],
    accepts: TENANT_READERS,
    access: { kind: 'tenant', role: 'member' },
    readOnly: true,
    commandAlias: true
  },
  {
    id: 'presetCreateCmd',
    method: 'POST',
    pattern: ['t', ':tenant', 'cmd', 'preset.create'],
    accepts: WRITERS,
    access: { kind: 'tenant', role: 'admin' },
    commandAlias: true
  },
  {
    id: 'presetPluginsCmd',
    method: 'POST',
    pattern: ['t', ':tenant', 'cmd', 'preset.plugins'],
    accepts: TENANT_READERS,
    access: { kind: 'tenant', role: 'member' },
    readOnly: true,
    commandAlias: true
  },
  {
    id: 'policyOptionsCmd',
    method: 'POST',
    pattern: ['t', ':tenant', 'cmd', 'policy.options'],
    accepts: TENANT_READERS,
    access: { kind: 'tenant', role: 'member' },
    readOnly: true,
    commandAlias: true
  },
  {
    id: 'presetUpdateCmd',
    method: 'POST',
    pattern: ['t', ':tenant', 'cmd', 'preset.update'],
    accepts: WRITERS,
    access: { kind: 'tenant', role: 'admin' },
    commandAlias: true
  },
  {
    id: 'workspacePresetUpdateCmd',
    method: 'POST',
    pattern: ['t', ':tenant', 'w', ':workspace', 'cmd', 'preset.update'],
    accepts: WRITERS,
    access: { kind: 'workspace', access: 'admin' },
    commandAlias: true
  },
  {
    id: 'workspaceMonorepoRead',
    method: 'GET',
    pattern: ['t', ':tenant', 'w', ':workspace', 'monorepo'],
    accepts: TENANT_READERS,
    access: { kind: 'workspace', access: 'read' },
    readOnly: true
  },
  {
    id: 'workspacePresetList',
    method: 'GET',
    pattern: ['t', ':tenant', 'w', ':workspace', 'presets'],
    accepts: TENANT_READERS,
    access: { kind: 'workspace', access: 'read' },
    readOnly: true
  },
  {
    id: 'workspacePresetCreate',
    method: 'POST',
    pattern: ['t', ':tenant', 'w', ':workspace', 'presets'],
    accepts: WRITERS,
    access: { kind: 'workspace', access: 'admin' }
  },
  {
    id: 'workspacePresetListCmd',
    method: 'POST',
    pattern: ['t', ':tenant', 'w', ':workspace', 'cmd', 'preset.list'],
    accepts: TENANT_READERS,
    access: { kind: 'workspace', access: 'read' },
    readOnly: true,
    commandAlias: true
  },
  {
    id: 'workspacePresetCreateCmd',
    method: 'POST',
    pattern: ['t', ':tenant', 'w', ':workspace', 'cmd', 'preset.create'],
    accepts: WRITERS,
    access: { kind: 'workspace', access: 'admin' },
    commandAlias: true
  },
  {
    id: 'auditListTenantCmd',
    method: 'POST',
    pattern: ['t', ':tenant', 'cmd', 'audit.list'],
    accepts: TENANT_READERS,
    access: { kind: 'tenant', role: 'member' },
    readOnly: true,
    commandAlias: true
  },
  {
    id: 'deliveryListBuildsCmd',
    method: 'POST',
    pattern: ['t', ':tenant', 'w', ':workspace', 'cmd', 'delivery.listBuilds'],
    accepts: READERS,
    readOnly: true,
    commandAlias: true
  },
  {
    id: 'buildEnqueueCmd',
    method: 'POST',
    pattern: ['t', ':tenant', 'w', ':workspace', 'cmd', 'build.enqueue'],
    accepts: [...DELIVERY_WRITERS, ByteCredential.editorSession],
    commandAlias: true
  },
  {
    id: 'deliveryRequestApprovalCmd',
    method: 'POST',
    pattern: ['t', ':tenant', 'w', ':workspace', 'cmd', 'delivery.requestApproval'],
    accepts: DELIVERY_WRITERS,
    commandAlias: true
  },
  {
    // A person decides in the console; no token can approve on their behalf.
    id: 'deliveryDecideApprovalCmd',
    method: 'POST',
    pattern: ['t', ':tenant', 'w', ':workspace', 'cmd', 'delivery.decideApproval'],
    accepts: [ByteCredential.consoleSession],
    access: { kind: 'workspace', access: 'admin' },
    commandAlias: true
  },
  {
    id: 'governanceListCmd',
    method: 'POST',
    pattern: ['t', ':tenant', 'cmd', 'governance.list'],
    accepts: TENANT_READERS,
    access: { kind: 'tenant', role: 'member' },
    readOnly: true,
    commandAlias: true
  },
  {
    id: 'governanceUpsertCmd',
    method: 'POST',
    pattern: ['t', ':tenant', 'cmd', 'governance.upsert'],
    accepts: DELIVERY_WRITERS,
    access: { kind: 'tenant', role: 'member' },
    commandAlias: true
  },
  {
    id: 'governanceShipCmd',
    method: 'POST',
    pattern: ['t', ':tenant', 'cmd', 'governance.ship'],
    accepts: DELIVERY_WRITERS,
    access: { kind: 'tenant', role: 'member' },
    commandAlias: true
  },
  {
    id: 'governanceDeleteCmd',
    method: 'POST',
    pattern: ['t', ':tenant', 'cmd', 'governance.delete'],
    accepts: DELIVERY_WRITERS,
    access: { kind: 'tenant', role: 'member' },
    commandAlias: true
  },
  {
    id: 'governanceSyncCmd',
    method: 'POST',
    pattern: [...PROJECT, 'cmd', 'governance.sync'],
    accepts: DELIVERY_WRITERS,
    access: 'write',
    commandAlias: true
  },
  {
    id: 'governanceOrgSummaryCmd',
    method: 'POST',
    pattern: ['t', ':tenant', 'cmd', 'governance.orgSummary'],
    accepts: TENANT_READERS,
    access: { kind: 'tenant', role: 'member' },
    readOnly: true,
    commandAlias: true
  },
  {
    id: 'governanceInspectSourceCmd',
    method: 'POST',
    pattern: ['t', ':tenant', 'cmd', 'governance.inspectSource'],
    accepts: TENANT_READERS,
    access: { kind: 'tenant', role: 'member' },
    readOnly: true,
    commandAlias: true
  },
  {
    id: 'projectApplyScaffoldCmd',
    method: 'POST',
    pattern: [...PROJECT, 'cmd', 'project.applyScaffold'],
    accepts: DELIVERY_WRITERS,
    access: 'write',
    commandAlias: true
  },
  {
    id: 'linkMintCodeCmd',
    method: 'POST',
    pattern: [...PROJECT, 'cmd', 'link.mintCode'],
    accepts: DELIVERY_WRITERS,
    access: 'write',
    commandAlias: true
  },
  {
    id: 'linkRedeem',
    method: 'POST',
    pattern: ['link', 'redeem'],
    accepts: 'public'
  },
  {
    id: 'devSessionRegister',
    method: 'POST',
    pattern: [...PROJECT, 'dev-sessions'],
    accepts: DELIVERY_WRITERS,
    access: 'write'
  },
  {
    id: 'devSessionList',
    method: 'GET',
    pattern: [...PROJECT, 'dev-sessions'],
    accepts: READERS,
    access: 'read',
    readOnly: true
  },
  {
    id: 'devSessionRemove',
    method: 'DELETE',
    pattern: [...PROJECT, 'dev-sessions'],
    accepts: DELIVERY_WRITERS,
    access: 'write'
  }
]

/** Translates a byte route access spec into the identity permission requirement. */
function requirementOf(access: IByteAccessSpec | undefined): ICommandRequirement {
  if (access === undefined) return { kind: 'user' }
  if (access === 'read' || access === 'write') return { kind: 'project', access }
  if (access.kind === 'release') return { kind: 'release' }
  if (access.kind === 'workspace') return { kind: 'workspace', access: access.access }
  return { kind: 'tenant', role: access.role }
}

/** Builds the scope and input passed to `IPermissionGate.check` for one byte route. */
function gateTargetOf(
  spec: IByteRouteSpec,
  params: Readonly<Record<string, string>>
): { readonly scope: ICommandScope; readonly input: Readonly<Record<string, unknown>> } {
  /** Optional command identifier; omitted on read-only routes so read tokens pass. */
  const commandPart = spec.readOnly === true ? {} : { command: spec.id }
  if (typeof spec.access === 'object' && spec.access.kind === 'tenant') {
    return {
      scope: { level: 'tenant', tenant: params.tenant, ...commandPart },
      input: {}
    }
  }
  if (typeof spec.access === 'object' && spec.access.kind === 'release') {
    return {
      scope: {
        level: 'workspace',
        tenant: params.tenant,
        workspace: params.workspace,
        ...commandPart
      },
      input: { project: params.project, env: params.env }
    }
  }
  return {
    scope: {
      level: 'workspace',
      tenant: params.tenant,
      workspace: params.workspace,
      ...commandPart
    },
    input: { project: params.project }
  }
}

/** Parameters of a matching pattern (supports trailing `'*'` wildcard), or undefined. */
function matchPattern(
  pattern: readonly string[],
  segments: readonly string[]
): Record<string, string> | undefined {
  const hasWildcard = pattern.length > 0 && pattern[pattern.length - 1] === '*'
  if (hasWildcard) {
    if (segments.length < pattern.length) return undefined
  } else if (pattern.length !== segments.length) {
    return undefined
  }
  /** Captured parameters. */
  const params: Record<string, string> = {}
  for (let index = 0; index < pattern.length; index += 1) {
    /** Pattern segment. */
    const part = pattern[index] as string
    if (part === '*') {
      params['*'] = segments.slice(index).join('/')
      return params
    }
    /** Request segment. */
    const value = segments[index] as string
    if (part.startsWith(':')) params[part.slice(1)] = value
    else if (part !== value) return undefined
  }
  return params
}

/** Credential kind of a resolved principal, as byte routes see it. */
function byteCredentialOf(principal: IResolvedPrincipal): ByteCredential | undefined {
  if (principal.session !== undefined)
    return principal.session.record.app === 'editor'
      ? ByteCredential.editorSession
      : ByteCredential.consoleSession
  if (principal.personalToken !== undefined) return ByteCredential.personalToken
  if (principal.agentToken !== undefined) return ByteCredential.agentToken
  return undefined
}

/** JSON response. */
function json(body: unknown, status: number, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers }
  })
}

/** Response headers of an answer's session directives. */
function sessionHeaders(answer: ICommandAnswer): Record<string, string> {
  /** Headers. */
  const headers: Record<string, string> = { ...answer.headers }
  if (answer.session?.set !== undefined) headers[IdentityHeader.sessionSet] = answer.session.set
  if (answer.session?.maxAgeSeconds !== undefined)
    headers[IdentityHeader.sessionMaxAge] = String(answer.session.maxAgeSeconds)
  if (answer.session?.clear === true)
    headers[IdentityHeader.sessionClear] = IdentityHeader.sessionClearValue
  return headers
}

/** Exit level and route ids of a command path, or undefined. */
function commandTarget(
  segments: readonly string[]
): { readonly scope: ICommandScope; readonly name?: string } | undefined {
  /** Service, tenant and workspace patterns. */
  const [a, b, c, d, e, f] = segments
  if (segments.length === 2 && a === 'cmd') return { scope: { level: 'service' }, name: b }
  if (segments.length === 1 && a === 'commands') return { scope: { level: 'service' } }
  if (a !== 't' || b === undefined) return undefined
  if (segments.length === 4 && c === 'cmd')
    return { scope: { level: 'tenant', tenant: b }, name: d }
  if (segments.length === 3 && c === 'commands') return { scope: { level: 'tenant', tenant: b } }
  if (c !== 'w' || d === undefined) return undefined
  /** Workspace scope. */
  const scope = { level: 'workspace' as CommandLevel, tenant: b, workspace: d }
  if (segments.length === 6 && e === 'cmd') return { scope, name: f }
  if (segments.length === 5 && e === 'commands') return { scope }
  return undefined
}

/**
 * The command exits and the byte route skeleton. Every request resolves its principal once through
 * identity; command calls go to the engine; byte routes check the credential kind first (before the
 * scope, so the answer never depends on whether the scope exists), then identity's origin and
 * permission checks, then the attached handler. Byte reads never slide the session. A path that is
 * neither answers `undefined`, so older routes can still match.
 */
export class CommandExits {
  /** Store. */
  readonly #store: CatalogStore
  /** Engine. */
  readonly #engine: CommandEngine
  /** Lister for `GET …/commands`. */
  readonly #lister: CommandLister
  /** Identity gate. */
  readonly #gate: IPermissionGate
  /** Identity entry. */
  readonly #principals: IPrincipalSource
  /** Attached byte handlers. */
  readonly #bytes: IByteHandlers
  /** Service clock. */
  readonly #clock: () => number

  /** Binds the exits to their collaborators. */
  constructor(options: {
    readonly store: CatalogStore
    readonly engine: CommandEngine
    readonly lister: CommandLister
    readonly gate: IPermissionGate
    readonly principals: IPrincipalSource
    readonly bytes: IByteHandlers
    readonly clock: () => number
  }) {
    this.#store = options.store
    this.#engine = options.engine
    this.#lister = options.lister
    this.#gate = options.gate
    this.#principals = options.principals
    this.#bytes = options.bytes
    this.#clock = options.clock
  }

  /** The attached byte routes, for the OpenAPI document. */
  routes(): IOpenApiRoute[] {
    /** Attached routes in table order. */
    const attached: IOpenApiRoute[] = []
    // Fixed table scan.
    for (const spec of BYTE_ROUTES) {
      if (this.#bytes[spec.id] === undefined) continue
      attached.push({
        id: spec.id,
        method: spec.method,
        pattern: spec.pattern,
        credential:
          spec.accepts === 'public' ? 'public' : spec.anonymous === true ? 'optional' : 'required'
      })
    }
    return attached
  }

  /** Answers a command or byte route request, or undefined when the path is not one. */
  async handle(
    request: Request,
    segments: readonly string[],
    address: string
  ): Promise<Response | undefined> {
    // Fixed table scan: check attached `/cmd/...` aliases ahead of the contract command engine.
    for (const spec of BYTE_ROUTES) {
      if (spec.commandAlias !== true || this.#bytes[spec.id] === undefined) continue
      /** Parameters. */
      const params =
        spec.method === request.method ? matchPattern(spec.pattern, segments) : undefined
      if (params !== undefined) return this.#byte(request, spec, params, address)
    }
    /** Command target. */
    const target = commandTarget(segments)
    if (target !== undefined) return this.#command(request, target, address)
    for (const spec of BYTE_ROUTES) {
      if (spec.commandAlias === true) continue
      /** Parameters. */
      const params =
        spec.method === request.method ? matchPattern(spec.pattern, segments) : undefined
      if (params !== undefined) return this.#byte(request, spec, params, address)
    }
    return undefined
  }

  /** One command call or listing. */
  async #command(
    request: Request,
    target: { readonly scope: ICommandScope; readonly name?: string },
    address: string
  ): Promise<Response> {
    /** Caller. */
    const principal = await this.#principals.principalOf(request, {
      address,
      slide: request.method === 'POST'
    })
    if (target.name === undefined || request.method === 'GET')
      return this.#listing(request, target, principal)
    if (request.method !== 'POST')
      return json(failureBody(new CatalogFailure(Code.requestInvalid)), 404)
    /** Request body `{ input }`. */
    let body: unknown
    try {
      body = await request.json()
    } catch {
      return json(failureBody(new CatalogFailure(Code.requestInvalid)), 400)
    }
    /** Answer. */
    const answer = await this.#engine.execute({
      name: target.name,
      scope: target.scope,
      input:
        typeof body === 'object' && body !== null ? (body as { input?: unknown }).input : undefined,
      principal,
      signal: request.signal
    })
    return json(answer.body, answer.status, sessionHeaders(answer))
  }

  /** `GET …/commands`: the same listing as `commands.list` on that exit. */
  async #listing(
    request: Request,
    target: { readonly scope: ICommandScope; readonly name?: string },
    principal: IResolvedPrincipal
  ): Promise<Response> {
    if (request.method !== 'GET' || target.name !== undefined)
      return json(failureBody(new CatalogFailure(Code.requestInvalid)), 404)
    try {
      /** Browser origin check for session callers. */
      const origin = this.#gate.origin(principal, { kind: 'authenticated' })
      if (!origin.ok) throw new CatalogFailure(origin.code)
      /** Gate result of the listing requirement. */
      const allowed = await this.#gate.check(
        this.#store.kv,
        principal,
        { kind: 'authenticated' },
        { ...target.scope, command: 'commands.list' },
        {}
      )
      if (!allowed.ok) throw new CatalogFailure(allowed.code)
      return json(
        { commands: await this.#lister.list(this.#store.kv, principal, target.scope) },
        200
      )
    } catch (error) {
      if (!isCatalogFailure(error)) throw error
      /** Headers carrying `TS-Session-Clear` when the session was invalid or expired. */
      const headers =
        error.code === Code.authRequired && principal.sessionInvalid === true
          ? { [IdentityHeader.sessionClear]: IdentityHeader.sessionClearValue }
          : undefined
      return json(failureBody(error), error.status, headers)
    }
  }

  /** One byte route: credential kind, origin and permission, then the handler. */
  async #byte(
    request: Request,
    spec: IByteRouteSpec,
    params: Readonly<Record<string, string>>,
    address: string
  ): Promise<Response> {
    /** Resolved caller, retained so `AUTH_REQUIRED` can still emit `TS-Session-Clear`. */
    let principal: IResolvedPrincipal | undefined
    try {
      /** Caller; byte routes never slide sessions. */
      principal =
        spec.accepts === 'public'
          ? await this.#principals.principalOf(new Request(request.url), { address, slide: false })
          : await this.#principals.principalOf(request, { address, slide: false })
      if (spec.accepts !== 'public' && !(spec.anonymous === true && principal.sort === 'none'))
        await this.#checkByte(spec, principal, params)
      /** Handler. */
      const handler = this.#bytes[spec.id]
      if (handler === undefined) throw new CatalogFailure(Code.requestInvalid)
      return await handler({
        store: this.#store,
        principal,
        params,
        request,
        now: () => new Date(this.#clock()).toISOString()
      })
    } catch (error) {
      if (!isCatalogFailure(error)) throw error
      /** Failure headers plus `TS-Session-Clear` when the session was invalid. */
      const headers: Record<string, string> = {
        ...error.headers,
        ...(error.code === Code.authRequired && principal?.sessionInvalid === true
          ? { [IdentityHeader.sessionClear]: IdentityHeader.sessionClearValue }
          : {})
      }
      return json(failureBody(error), error.status, headers)
    }
  }

  /** Credential kind (before scope), browser origin, then the route's permission requirement. */
  async #checkByte(
    spec: IByteRouteSpec,
    principal: IResolvedPrincipal,
    params: Readonly<Record<string, string>>
  ): Promise<void> {
    /** Kind of the credential. */
    const kind = byteCredentialOf(principal)
    if (kind === undefined) throw new CatalogFailure(Code.authRequired)
    /** Accepted kinds. */
    const accepts = spec.accepts as readonly ByteCredential[]
    if (!accepts.includes(kind)) throw new CatalogFailure(Code.authForbidden)
    /** Requirement of the route. */
    const requirement = requirementOf(spec.access)
    if (spec.method === 'PUT' || spec.method === 'POST') {
      /** Origin result. */
      const origin = this.#gate.origin(principal, requirement)
      if (!origin.ok) throw new CatalogFailure(origin.code)
    }
    if (spec.access === undefined) return
    /** Scope and input for the identity permission gate. */
    const target = gateTargetOf(spec, params)
    /** Permission result. */
    const allowed = await this.#gate.check(
      this.#store.kv,
      principal,
      requirement,
      target.scope,
      target.input
    )
    if (!allowed.ok) throw new CatalogFailure(allowed.code)
  }
}
