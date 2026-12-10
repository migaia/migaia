/** Reactive derivation for Project Home dialogs (Copy Project, Sync Conflicts, Link Local Folder). */
import { defineDerive, normalizeUiLocale } from '@migaia/part-host'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import { buildLinkPreview } from '../helpers/project-chrome.ts'
import { parseMe, resolveTenantLabel } from '../helpers/shell-parse.ts'
import { tConsole } from '../messages/console.ts'

/** Supported local workspace config format options offered in Link Local Folder. */
const LINK_FORMAT_OPTIONS = [
  { id: 'ts', label: 'config.ts' },
  { id: 'json', label: 'config.json' }
] as const

/** Computes Copy Project options, 3-way sync conflict rows, and Link Local Folder preview. */
export function computeProjectDialogsView(stores: {
  readonly session: Record<string, unknown>
  readonly ui: Record<string, unknown>
  readonly catalog: Record<string, unknown>
}) {
  const { session: s, ui: u, catalog: c } = stores
  const locale = normalizeUiLocale(s.locale, CONSOLE_DEFAULT_LOCALE)
  const tenant = String(s.activeTenant ?? '')
  const workspace = String(s.activeWorkspace ?? '')
  const project = String(s.activeProject ?? '')
  const rootMe = c.me as
    | ({ readonly output?: Record<string, unknown> } & Record<string, unknown>)
    | undefined
  const tenants = (rootMe?.output?.tenants ?? rootMe?.tenants ?? []) as readonly Record<
    string,
    unknown
  >[]
  const matched = tenants.find((t) => t.id === tenant)
  const isReadOnlyDemo = matched?.name === 'Demo' || tenant === 'demo' || matched?.role === 'viewer'
  const decisions = (u.syncDecisions as Record<string, string> | undefined) ?? {}
  const syncConflictRows = (
    Array.isArray(u.syncConflicts) ? (u.syncConflicts as readonly Record<string, unknown>[]) : []
  ).map((item, i) => {
    const path = typeof item.path === 'string' ? item.path : `conflict-${i}`
    const decision = decisions[path] === 'accept' ? 'accept' : 'skip'
    return {
      id: path,
      path,
      kind: typeof item.kind === 'string' ? item.kind : 'modified',
      decision,
      acceptVariant: decision === 'accept' ? 'primary' : 'ghost',
      skipVariant: decision === 'skip' ? 'primary' : 'ghost'
    }
  })
  const lockedList = Array.isArray(u.syncLockedVersions)
    ? (u.syncLockedVersions as readonly string[])
    : []
  /** Signed-in user and organizations, for the organizations' display names. */
  const me = parseMe(c.me)
  const writableTenants = me.tenants
    .filter((t) => t.name !== 'Demo' && t.id !== 'demo' && t.role !== 'viewer')
    .map((t) => ({
      id: t.id,
      // A personal organization is stored with a name in the signup language; show it in the
      // UI language, as the organization switcher does.
      label: resolveTenantLabel(t, t.id, me.userDisplayName, locale)
    }))
  const copyTenantOptions =
    writableTenants.length > 0
      ? writableTenants
      : tenant !== ''
        ? [{ id: tenant, label: String(matched?.name ?? tenant) }]
        : []
  const targetWsRaw = Array.isArray(c.copyTargetWorkspaces)
    ? (c.copyTargetWorkspaces as readonly Record<string, unknown>[])
    : []
  const fallbackWsRaw =
    !isReadOnlyDemo && Array.isArray(c.workspaces)
      ? (c.workspaces as readonly Record<string, unknown>[])
      : []
  const copyWorkspaceOptions = (targetWsRaw.length > 0 ? targetWsRaw : fallbackWsRaw)
    .filter((w) => typeof w.id === 'string' && w.id !== '')
    .map((w) => ({
      id: String(w.id),
      label: typeof w.title === 'string' && w.title.trim() !== '' ? w.title.trim() : String(w.id)
    }))
  const { linkCommandText, linkConfigPreview } = buildLinkPreview(
    tenant,
    workspace,
    project,
    s,
    u,
    c.me
  )
  return {
    copyTenantOptions,
    copyWorkspaceOptions,
    copyWorkspaceEmpty: copyWorkspaceOptions.length === 0,
    copyNoWorkspaceText: tConsole(locale, 'project.copyNoWorkspace'),
    syncConflictRows,
    hasLockedSyncVersions: lockedList.length > 0,
    syncLockedSummary:
      lockedList.length > 0
        ? `${tConsole(locale, 'sync.lockedLabel')}: ${lockedList.join(', ')}`
        : '',
    linkCommandText,
    linkConfigPreview,
    linkFormatOptions: LINK_FORMAT_OPTIONS
  }
}

export default defineDerive({
  reads: ['session', 'ui', 'catalog'],
  compute: 'computeProjectDialogsView'
})
