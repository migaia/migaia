/** Reactive derivation for list/table/settings pages (Builds, History, Data, Assets, Materials, Members, Presets, Audit, Profile). */
import { defineDerive } from '@migaia/part-host'
import type { ITianshuSegmentOption, ITianshuTableColumn } from '@migaia/part-plugin-shadcn'

/** One declarative data-table column definition. */
type IRowCol = ITianshuTableColumn<Record<string, unknown>>

/** One sub-navigation tab item. */
type ISubTabItem = {
  readonly id: string
  readonly label: string
  readonly active?: boolean
}
import { formatAuditSentence } from '../helpers/audit-format.ts'
import { formatRelativeTime } from '../helpers/format.ts'
import { tConsole } from '../messages/console.ts'

/** Converts an unknown list into typed record array. */
function asRecords(raw: unknown): readonly Record<string, unknown>[] {
  return Array.isArray(raw) ? (raw as readonly Record<string, unknown>[]) : []
}

/** Computes all list, table, and profile view-models from `session`, `ui`, and `catalog` stores. */
export function computeListView(stores: {
  readonly session: Record<string, unknown>
  readonly ui: Record<string, unknown>
  readonly catalog: Record<string, unknown>
}) {
  const s = stores.session
  const u = stores.ui
  const c = stores.catalog
  const locale = s.locale === 'en' ? 'en' : 'zh'
  const query = String(u.searchQuery ?? '').trim().toLowerCase()

  const rawBuilds = asRecords(c.builds)
  const buildRows = rawBuilds
    .map((b, i) => ({
      id: typeof b.id === 'string' ? b.id : `build-${i}`,
      env: typeof b.env === 'string' ? b.env : 'staging',
      status: typeof b.status === 'string' ? b.status : 'ready',
      version: typeof b.version === 'string' ? b.version : String(b.hash ?? b.id ?? ''),
      createdAt: formatRelativeTime((b.createdAt ?? b.at) as string | number | undefined, locale).relative
    }))
    .filter((r) => query === '' || r.id.toLowerCase().includes(query) || r.env.toLowerCase().includes(query))

  const buildColumns: readonly IRowCol[] = [
    { id: 'id', header: tConsole(locale, 'builds.colId'), field: 'id', bold: true },
    { id: 'env', header: tConsole(locale, 'builds.colEnv'), field: 'env', tag: true },
    { id: 'status', header: tConsole(locale, 'builds.colStatus'), field: 'status', tag: true },
    { id: 'createdAt', header: tConsole(locale, 'builds.colTime'), field: 'createdAt', align: 'right' }
  ]

  const rawMap = c.projectMap as { readonly nodes?: readonly Record<string, unknown>[] } | null | undefined
  const mapNodes = Array.isArray(rawMap?.nodes) ? rawMap.nodes : []
  const resourceRows = mapNodes
    .filter((n) => n.kind === 'resource' || n.kind === 'store' || n.kind === 'effect')
    .map((n, i) => ({
      id: typeof n.id === 'string' ? n.id : `res-${i}`,
      name: typeof n.label === 'string' ? n.label : String(n.id ?? ''),
      kind: typeof n.kind === 'string' ? n.kind : 'resource',
      address: typeof n.address === 'string' ? n.address : String(n.id ?? '')
    }))
    .filter((r) => query === '' || r.name.toLowerCase().includes(query) || r.kind.toLowerCase().includes(query))

  const modelRows = mapNodes
    .filter((n) => n.kind === 'type' || n.kind === 'derive' || n.kind === 'contract')
    .map((n, i) => ({
      id: typeof n.id === 'string' ? n.id : `mod-${i}`,
      name: typeof n.label === 'string' ? n.label : String(n.id ?? ''),
      kind: typeof n.kind === 'string' ? n.kind : 'type',
      address: typeof n.address === 'string' ? n.address : String(n.id ?? '')
    }))
    .filter((r) => query === '' || r.name.toLowerCase().includes(query) || r.kind.toLowerCase().includes(query))

  const dataColumns: readonly IRowCol[] = [
    { id: 'name', header: tConsole(locale, 'common.name'), field: 'name', bold: true },
    { id: 'kind', header: tConsole(locale, 'common.kind'), field: 'kind', tag: true },
    { id: 'address', header: tConsole(locale, 'common.address'), field: 'address' }
  ]

  const dataTab = String(u.dataTab ?? 'resources') === 'models' ? 'models' : 'resources'
  const dataTabs: readonly ISubTabItem[] = [
    { id: 'resources', label: tConsole(locale, 'data.tabResources'), active: dataTab === 'resources' },
    { id: 'models', label: tConsole(locale, 'data.tabModels'), active: dataTab === 'models' }
  ]

  const rawMaterials = asRecords(c.materials)
  const scopeFilter = String(u.scopeFilter ?? 'all')
  const materialRows = rawMaterials
    .map((m, i) => ({
      id: typeof m.id === 'string' ? m.id : `mat-${i}`,
      name: typeof m.name === 'string' ? m.name : String(m.id ?? ''),
      scope: typeof m.scope === 'string' ? m.scope : 'project',
      version: typeof m.version === 'string' ? m.version : '0.1.0'
    }))
    .filter((r) => (scopeFilter === 'all' || r.scope === scopeFilter) && (query === '' || r.name.toLowerCase().includes(query)))

  const materialColumns: readonly IRowCol[] = [
    { id: 'name', header: tConsole(locale, 'common.name'), field: 'name', bold: true },
    { id: 'scope', header: tConsole(locale, 'materials.colScope'), field: 'scope', tag: true },
    { id: 'version', header: tConsole(locale, 'materials.colVersion'), field: 'version', align: 'right' }
  ]
  const scopeOptions: readonly ITianshuSegmentOption[] = [
    { id: 'all', label: tConsole(locale, 'common.all') },
    { id: 'project', label: tConsole(locale, 'materials.scopeProject') },
    { id: 'workspace', label: tConsole(locale, 'materials.scopeWorkspace') },
    { id: 'tenant', label: tConsole(locale, 'materials.scopeTenant') }
  ]

  const rawMembers = asRecords(c.members)
  const roleFilter = String(u.roleFilter ?? 'all')
  const memberRows = rawMembers
    .map((m, i) => {
      const principal =
        typeof m.principal === 'string'
          ? m.principal
          : typeof m.id === 'string'
            ? m.id
            : typeof m.email === 'string'
              ? m.email
              : `mem-${i}`
      const name =
        typeof m.displayName === 'string' && m.displayName !== ''
          ? m.displayName
          : String(m.email ?? principal)
      const email = typeof m.email === 'string' ? m.email : ''
      const role = typeof m.role === 'string' ? m.role : 'member'
      const roleLabel =
        role === 'owner'
          ? tConsole(locale, 'role.owner')
          : role === 'admin'
            ? tConsole(locale, 'role.admin')
            : tConsole(locale, 'role.member')
      const summary = email !== '' && email !== name ? `${name} · ${email} · ${roleLabel}` : `${name} · ${roleLabel}`
      return {
        id: principal,
        principal,
        name,
        email,
        role,
        roleLabel,
        summary,
        status: typeof m.status === 'string' ? m.status : 'active'
      }
    })
    .filter(
      (r) =>
        (roleFilter === 'all' || r.role === roleFilter) &&
        (query === '' ||
          r.name.toLowerCase().includes(query) ||
          r.email.toLowerCase().includes(query) ||
          r.principal.toLowerCase().includes(query))
    )

  const roleFilterOptions: readonly ITianshuSegmentOption[] = [
    { id: 'all', label: tConsole(locale, 'common.all') },
    { id: 'owner', label: tConsole(locale, 'role.owner') },
    { id: 'admin', label: tConsole(locale, 'role.admin') },
    { id: 'member', label: tConsole(locale, 'role.member') }
  ]
  const roleEditOptions: readonly ITianshuSegmentOption[] = [
    { id: 'owner', label: tConsole(locale, 'role.owner') },
    { id: 'admin', label: tConsole(locale, 'role.admin') },
    { id: 'member', label: tConsole(locale, 'role.member') }
  ]
  const grantAccessOptions: readonly ITianshuSegmentOption[] = [
    { id: 'read', label: tConsole(locale, 'grant.read') },
    { id: 'write', label: tConsole(locale, 'grant.write') },
    { id: 'admin', label: tConsole(locale, 'grant.admin') },
    { id: 'publish', label: tConsole(locale, 'grant.publish') }
  ]

  const memberColumns: readonly IRowCol[] = [
    { id: 'name', header: tConsole(locale, 'common.name'), field: 'name', bold: true },
    { id: 'email', header: tConsole(locale, 'auth.email'), field: 'email' },
    { id: 'role', header: tConsole(locale, 'members.colRole'), field: 'role', tag: true },
    { id: 'status', header: tConsole(locale, 'common.status'), field: 'status', tag: true }
  ]

  const rawPresets = asRecords(c.presets)
  const presetRows = rawPresets
    .map((p, i) => ({
      id: typeof p.id === 'string' ? p.id : `preset-${i}`,
      name: typeof p.name === 'string' && p.name !== '' ? p.name : String(p.id ?? ''),
      version: typeof p.version === 'string' ? p.version : '1.0.0',
      scope: typeof p.scope === 'string' ? p.scope : 'tenant'
    }))
    .filter((r) => query === '' || r.name.toLowerCase().includes(query) || r.id.toLowerCase().includes(query))

  const presetColumns: readonly IRowCol[] = [
    { id: 'name', header: tConsole(locale, 'common.name'), field: 'name', bold: true },
    { id: 'id', header: tConsole(locale, 'common.id'), field: 'id' },
    { id: 'version', header: tConsole(locale, 'materials.colVersion'), field: 'version', tag: true }
  ]

  const nameLookup = new Map<string, string>()
  for (const w of asRecords(c.workspaces)) {
    if (typeof w.id === 'string' && typeof w.title === 'string' && w.title.trim() !== '') nameLookup.set(w.id, w.title.trim())
  }
  for (const p of asRecords(c.projects)) {
    if (typeof p.id === 'string' && typeof p.title === 'string' && p.title.trim() !== '') nameLookup.set(p.id, p.title.trim())
  }

  const rawAudit = asRecords(c.audit)
  const auditRows = rawAudit
    .map((rec, i) => ({
      id: typeof rec.id === 'string' ? rec.id : `audit-${i}`,
      summary: formatAuditSentence(
        {
          command: typeof rec.command === 'string' ? rec.command : undefined,
          action: typeof rec.action === 'string' ? rec.action : undefined,
          actor: typeof rec.actor === 'string' ? rec.actor : undefined,
          actorName: typeof rec.actorName === 'string' ? rec.actorName : undefined,
          target: typeof rec.target === 'string' ? rec.target : undefined,
          targetName: typeof rec.targetName === 'string' ? rec.targetName : undefined,
          project: typeof rec.project === 'string' ? rec.project : undefined,
          projectTitle: typeof rec.projectTitle === 'string' ? rec.projectTitle : undefined,
          workspace: typeof rec.workspace === 'string' ? rec.workspace : undefined,
          workspaceTitle: typeof rec.workspaceTitle === 'string' ? rec.workspaceTitle : undefined
        },
        locale,
        nameLookup
      ),
      when: formatRelativeTime((rec.createdAt ?? rec.at ?? rec.timestamp) as string | number | undefined, locale).relative
    }))
    .filter((r) => query === '' || r.summary.toLowerCase().includes(query))

  const auditColumns: readonly IRowCol[] = [
    { id: 'summary', header: tConsole(locale, 'audit.colSummary'), field: 'summary', bold: true },
    { id: 'when', header: tConsole(locale, 'builds.colTime'), field: 'when', align: 'right' }
  ]

  const rawOutbox = asRecords(c.outbox)
  const outboxRows = rawOutbox.map((o, i) => ({
    id: typeof o.id === 'string' ? o.id : `mail-${i}`,
    to: typeof o.to === 'string' ? o.to : '',
    subject: typeof o.subject === 'string' ? o.subject : String(o.kind ?? ''),
    when: formatRelativeTime((o.createdAt ?? o.at) as string | number | undefined, locale).relative
  }))
  const outboxColumns: readonly IRowCol[] = [
    { id: 'to', header: tConsole(locale, 'profile.colTo'), field: 'to', bold: true },
    { id: 'subject', header: tConsole(locale, 'profile.colSubject'), field: 'subject' },
    { id: 'when', header: tConsole(locale, 'builds.colTime'), field: 'when', align: 'right' }
  ]

  const rawMc = c.materialCenter as {
    readonly taxonomy?: readonly Record<string, unknown>[]
    readonly items?: readonly Record<string, unknown>[]
  } | null | undefined
  const mcItems = Array.isArray(rawMc?.items) ? rawMc.items : []
  const materialCenterRows = mcItems
    .map((m, i) => ({
      id: typeof m.address === 'string' ? m.address : `mc-${i}`,
      name: typeof m.label === 'string' ? m.label : String(m.id ?? ''),
      kind: typeof m.kind === 'string' ? m.kind : 'part',
      scope: typeof m.scope === 'string' ? m.scope : 'project',
      version: typeof m.version === 'string' ? m.version : '0.1.0'
    }))
    .filter((r) => (scopeFilter === 'all' || r.scope === scopeFilter) && (query === '' || r.name.toLowerCase().includes(query) || r.kind.toLowerCase().includes(query)))

  const effectiveMaterialRows = materialCenterRows.length > 0 ? materialCenterRows : materialRows
  const tokenSwatchRows = [
    { token: '--bg', darkValue: 'oklch(0.145 0.012 260)', lightValue: 'oklch(0.985 0.004 260)' },
    { token: '--surface', darkValue: 'oklch(0.185 0.014 260)', lightValue: 'oklch(1 0 0)' },
    { token: '--accent', darkValue: 'oklch(0.79 0.145 78)', lightValue: 'oklch(0.54 0.14 68)' },
    { token: '--indigo', darkValue: 'oklch(0.72 0.14 265)', lightValue: 'oklch(0.48 0.16 265)' }
  ]
  const messageMatrixRows = [
    { key: 'nav.projectMap', zh: '项目地图', en: 'Map' },
    { key: 'nav.materials', zh: '物料', en: 'Materials' },
    { key: 'project.copyBtn', zh: '复制项目', en: 'Copy project' }
  ]
  const rawProjInt = c.projectIntegrations as { readonly items?: readonly Record<string, unknown>[] } | null | undefined
  const rawPlatInt = c.platformIntegrations as { readonly items?: readonly Record<string, unknown>[] } | null | undefined
  const intSource = Array.isArray(rawProjInt?.items) ? rawProjInt.items : Array.isArray(rawPlatInt?.items) ? rawPlatInt.items : []
  const integrationCards = intSource.slice(0, 12).map((item, i) => ({
    id: typeof item.id === 'string' ? item.id : `int-${i}`,
    name: typeof item.name === 'string' ? item.name : String(item.id ?? ''),
    category: typeof item.category === 'string' ? item.category : 'platform',
    version: typeof item.version === 'string' ? item.version : '',
    statusLabel: String(item.status ?? 'approved'),
    statusTone: item.enabled === true ? 'ok' : 'neutral',
    enabled: item.enabled === true
  }))

  return {
    buildRows,
    buildColumns,
    hasBuilds: buildRows.length > 0,
    isEmptyBuilds: buildRows.length === 0,
    buildsLoading: c.buildsStatus === 'loading',
    dataTab,
    dataTabs,
    isResourcesTab: dataTab === 'resources',
    isModelsTab: dataTab === 'models',
    resourceRows,
    modelRows,
    dataColumns,
    hasResources: resourceRows.length > 0,
    hasModels: modelRows.length > 0,
    materialRows: effectiveMaterialRows,
    materialColumns,
    scopeOptions,
    tokenSwatchRows,
    messageMatrixRows,
    integrationCards,
    hasIntegrations: integrationCards.length > 0,
    hasMaterials: effectiveMaterialRows.length > 0,
    isEmptyMaterials: effectiveMaterialRows.length === 0,
    memberRows,
    memberColumns,
    roleFilterOptions,
    roleEditOptions,
    grantAccessOptions,
    hasMembers: memberRows.length > 0,
    isEmptyMembers: memberRows.length === 0,
    presetRows,
    presetColumns,
    hasPresets: presetRows.length > 0,
    isEmptyPresets: presetRows.length === 0,
    auditRows,
    auditColumns,
    hasAudit: auditRows.length > 0,
    isEmptyAudit: auditRows.length === 0,
    outboxRows,
    outboxColumns,
    hasOutbox: outboxRows.length > 0,
    isEmptyOutbox: outboxRows.length === 0
  }
}

export default defineDerive({
  reads: ['session', 'ui', 'catalog'],
  compute: 'computeListView'
})
