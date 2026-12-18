/** Shared pure helpers for parsing `auth.me` tenants and resolving labels/crumbs in shell derives. */
import { defineHelper } from '@migaia/part-host'
import { formatMessage } from '@migaia/part-runtime'
import { tConsole } from '../messages/console.ts'

/** Normalized tenant entry parsed from `catalog.me`. */
export type ITenantItem = {
  readonly id: string
  readonly name: string
  readonly kind: string
  readonly role?: string
  readonly isDefaultPersonal: boolean
}

/** Parses `catalog.me` payload into user identity fields and normalized tenant entries. */
export function parseMe(raw: unknown) {
  const root = raw as
    | ({ readonly output?: Record<string, unknown> } & Record<string, unknown>)
    | undefined
  const user = (root?.output?.user ?? root?.user) as Record<string, unknown> | undefined
  const rawTenants = (root?.output?.tenants ?? root?.tenants ?? []) as readonly Record<
    string,
    unknown
  >[]
  const userDisplayName = typeof user?.displayName === 'string' ? user.displayName : ''
  const zhDefault =
    userDisplayName !== ''
      ? formatMessage(tConsole('zh', 'tenant.personalWorkspace'), { name: userDisplayName })
      : ''
  const enDefault =
    userDisplayName !== ''
      ? formatMessage(tConsole('en', 'tenant.personalWorkspace'), { name: userDisplayName })
      : ''
  const tenants: ITenantItem[] = []
  for (const item of rawTenants) {
    const id = typeof item.id === 'string' ? item.id : ''
    if (id === '') continue
    const name = typeof item.name === 'string' ? item.name.trim() : ''
    const kind = typeof item.kind === 'string' ? item.kind : 'personal'
    const role = typeof item.role === 'string' ? item.role : undefined
    const isDefaultPersonal =
      kind !== 'team' &&
      (item.defaultName === true ||
        item.isDefaultPersonal === true ||
        name === '' ||
        name === id ||
        (userDisplayName !== '' && (name === zhDefault || name === enDefault)))
    tenants.push({ id, name, kind, isDefaultPersonal, ...(role !== undefined ? { role } : {}) })
  }
  return {
    userId: typeof user?.id === 'string' ? user.id : '',
    userDisplayName,
    userEmail: typeof user?.email === 'string' ? user.email : '',
    tenants
  }
}

/** Resolves human-friendly display label for a tenant record. */
export function resolveTenantLabel(
  matched: ITenantItem | undefined,
  tenantId: string,
  userName: string,
  locale: string
): string {
  const rawName = matched?.name ?? ''
  if (rawName === 'Demo' || tenantId === 'demo') return tConsole(locale, 'tenant.demoLabel')
  if (matched !== undefined && !matched.isDefaultPersonal && rawName !== '' && rawName !== tenantId)
    return rawName
  if (userName !== '' && userName !== tConsole(locale, 'user.menu')) {
    return formatMessage(tConsole(locale, 'tenant.personalWorkspace'), { name: userName })
  }
  return tConsole(locale, 'tenant.personalKind')
}

/** Returns the leaf breadcrumb entry for tenant-level subpages when applicable. */
export function leafCrumb(
  path: string,
  locale: string
): { readonly id: string; readonly label: string } | undefined {
  if (/^\/t\/[^/]+\/new$/.test(path))
    return { id: 'create-workspace', label: tConsole(locale, 'workspace.createBtn') }
  if (/^\/t\/[^/]+\/w\/[^/]+\/new$/.test(path))
    return { id: 'create-project', label: tConsole(locale, 'project.title') }
  if (path.endsWith('/members')) return { id: 'members', label: tConsole(locale, 'nav.members') }
  if (path.endsWith('/presets')) return { id: 'presets', label: tConsole(locale, 'nav.presets') }
  if (path.endsWith('/governance'))
    return { id: 'governance', label: tConsole(locale, 'gov.title') }
  if (path.endsWith('/audit')) return { id: 'audit', label: tConsole(locale, 'nav.audit') }
  if (path.endsWith('/settings'))
    return { id: 'settings', label: tConsole(locale, 'nav.tenantSettings') }
  if (path === '/me') return { id: 'profile', label: tConsole(locale, 'nav.profile') }
  return undefined
}

export default defineHelper({})
