/** Reactive derivation for Tenant Home, Workspace Home, and Tenant Settings (incl. F-13b & F-activity). */
import {
  defineDerive,
  deriveProjectPackageManifest,
  deriveThemeCssEntries
} from '@migaia/part-host'
import type { ITianshuActivityItem, ITianshuPresetCard, ITianshuStatItem } from '@migaia/part-plugin-shadcn'
import { formatAuditSentence } from '../helpers/audit-format.ts'
import { formatRelativeTime } from '../helpers/format.ts'
import { deriveSlugFromTitle } from '../helpers/nav.ts'
import { tConsole } from '../messages/console.ts'

/** Computes Tenant Home, Workspace Home, and Tenant Settings view models. */
export function computeHomeView(stores: {
  readonly session: Record<string, unknown>
  readonly ui: Record<string, unknown>
  readonly catalog: Record<string, unknown>
  readonly forms: Record<string, unknown>
}) {
  const s = stores.session
  const u = stores.ui
  const c = stores.catalog
  const f = stores.forms
  const locale = s.locale === 'en' ? 'en' : 'zh'
  const tenant = String(s.activeTenant ?? '')
  const workspace = String(s.activeWorkspace ?? '')
  const rootMe = c.me as { readonly output?: Record<string, unknown> } & Record<string, unknown> | undefined
  const tenants = ((rootMe?.output?.tenants ?? rootMe?.tenants ?? []) as readonly Record<string, unknown>[])
  const matched = tenants.find((t) => t.id === tenant)
  const demoTenant = tenants.find((t) => t.name === 'Demo' || t.id === 'demo')
  const isReadOnlyDemo = matched?.name === 'Demo' || tenant === 'demo' || matched?.role === 'viewer'
  const canWrite = !isReadOnlyDemo

  const rawWs = Array.isArray(c.workspaces) ? (c.workspaces as readonly Record<string, unknown>[]) : []
  const rawProj = Array.isArray(c.projects) ? (c.projects as readonly Record<string, unknown>[]) : []
  const workspaces = rawWs
    .filter((w) => typeof w.id === 'string' && w.id !== '')
    .map((w) => ({ id: String(w.id), title: typeof w.title === 'string' && w.title.trim() !== '' ? w.title.trim() : String(w.id) }))
  const projects = rawProj
    .filter((p) => typeof p.id === 'string' && p.id !== '')
    .map((p) => ({
      id: String(p.id),
      title: typeof p.title === 'string' && p.title.trim() !== '' ? p.title.trim() : String(p.id),
      workspace: typeof p.workspace === 'string' ? p.workspace : (workspaces[0]?.id ?? workspace),
      preset: typeof p.preset === 'string' ? p.preset : 'dev'
    }))

  const nameLookup = new Map<string, string>()
  for (const w of workspaces) nameLookup.set(w.id, w.title)
  for (const p of projects) nameLookup.set(p.id, p.title)

  const rawAudit = Array.isArray(c.audit) ? (c.audit as readonly Record<string, unknown>[]) : []
  const activity: readonly ITianshuActivityItem[] = rawAudit.slice(0, 6).map((rec, i) => {
    const rel = formatRelativeTime((rec.createdAt ?? rec.at ?? rec.timestamp) as string | number | undefined, locale)
    return {
      id: typeof rec.id === 'string' ? rec.id : `act-${i}`,
      title: formatAuditSentence(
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
      when: rel.relative,
      tone: i === 0 ? 'accent' : undefined
    }
  })

  const stats: readonly ITianshuStatItem[] = [
    { id: 'workspaces', label: tConsole(locale, 'tenant.statWorkspaces'), value: workspaces.length },
    { id: 'projects', label: tConsole(locale, 'tenant.statProjects'), value: projects.length },
    { id: 'builds', label: tConsole(locale, 'tenant.statBuilds'), value: projects.length },
    { id: 'activity', label: tConsole(locale, 'tenant.statActivity'), value: activity.length }
  ]

  const wsProjects = projects.filter((p) => p.workspace === workspace || workspace === '')
  const presetCards: ITianshuPresetCard[] = [
    { id: 'nova-zinc', title: tConsole(locale, 'preset.cardAdminTitle'), description: tConsole(locale, 'preset.cardAdminDesc') },
    { id: 'tianshu-default', title: tConsole(locale, 'preset.cardLandingTitle'), description: tConsole(locale, 'preset.cardLandingDesc') },
    { id: 'blank', title: tConsole(locale, 'preset.cardBlankTitle'), description: tConsole(locale, 'preset.cardBlankDesc') }
  ]
  const rawPresets = Array.isArray(c.presets) ? (c.presets as readonly Record<string, unknown>[]) : []
  const seenPreset = new Set(presetCards.map((p) => p.id))
  for (const item of rawPresets) {
    const id = typeof item.id === 'string' ? item.id.trim() : ''
    if (id === '' || seenPreset.has(id)) continue
    seenPreset.add(id)
    presetCards.push({ id, title: typeof item.name === 'string' && item.name.trim() !== '' ? item.name.trim() : id, description: id })
  }

  const isEmptyWorkspaces = workspaces.length === 0
  const isEmptyProjects = wsProjects.length === 0
  const wsTitle = workspaces.find((w) => w.id === workspace)?.title ?? workspace
  const previewWsSlug = String(f.newWorkspaceId ?? '').trim() || (String(f.newWorkspaceTitle ?? '').trim() !== '' ? deriveSlugFromTitle(String(f.newWorkspaceTitle ?? ''), 'ws') : 'workspace')
  const previewProjSlug = String(f.newProjectId ?? '').trim() || (String(f.newProjectTitle ?? '').trim() !== '' ? deriveSlugFromTitle(String(f.newProjectTitle ?? ''), 'proj') : 'project')
  const effectiveTenantName = String(f.renameTenantName ?? '').trim() !== '' ? String(f.renameTenantName ?? '') : String(matched?.name ?? tenant)

  const selectedPreset = String(f.newProjectPreset || presetCards[0]?.id || 'nova-zinc')
  const pkgKind = f.newProjectKind === 'library' ? 'library' : 'app'
  const themeMode =
    f.newProjectThemeMode === 'global-style' || f.newProjectThemeMode === 'style-hooks'
      ? f.newProjectThemeMode
      : 'hybrid'
  const entryCss = f.newProjectEntryCss === 'main.css' ? 'main.css' : 'root.css'
  const repoUrl = String(f.newProjectRepoUrl ?? '').trim()
  const rawCustomScript = String(f.newProjectCustomScript ?? '').trim()
  const eqIdx = rawCustomScript.indexOf('=')
  const customScripts =
    eqIdx > 0
      ? { [rawCustomScript.slice(0, eqIdx).trim()]: rawCustomScript.slice(eqIdx + 1).trim() }
      : undefined
  const derivedManifest = deriveProjectPackageManifest({
    packageName: `@${tenant || 'org'}/${previewProjSlug || 'app'}`,
    projectKind: pkgKind,
    presetId: selectedPreset,
    plugins: ['@migaia/part-plugin-shadcn', '@migaia/part-plugin-graphics'],
    themeStrategy: {
      mode: themeMode,
      entryCss,
      tokenCss: 'token.css',
      importTokensInEntry: true,
      tailwind: true
    },
    ...(repoUrl !== '' ? { repository: { type: 'git' as const, url: repoUrl } } : {}),
    ...(customScripts !== undefined ? { customScripts } : {}),
    orgOverrides: [
      {
        pkg: 'esbuild',
        range: '>=0.25.0',
        reason: 'Org security floor',
        source: 'org',
        locked: true
      }
    ]
  })
  const derivedCss = deriveThemeCssEntries({
    strategy: {
      mode: themeMode,
      entryCss,
      tokenCss: 'token.css',
      importTokensInEntry: true,
      tailwind: true
    },
    tokens: { '--bg': 'oklch(0.20 0.02 262)', '--text': 'oklch(0.98 0.005 85)' }
  })
  const derivedManifestPreview = `${JSON.stringify(
    {
      name: derivedManifest.name,
      private: derivedManifest.private,
      type: derivedManifest.type,
      sideEffects: derivedManifest.sideEffects,
      ...(derivedManifest.repository !== undefined ? { repository: derivedManifest.repository } : {}),
      ...(derivedManifest.exports !== undefined ? { exports: derivedManifest.exports } : {}),
      scripts: derivedManifest.scripts,
      dependencies: derivedManifest.dependencies,
      ...(derivedManifest.peerDependencies !== undefined ? { peerDependencies: derivedManifest.peerDependencies } : {}),
      overrides: derivedManifest.overrides
    },
    null,
    2
  )}\n\n/* ${entryCss} */\n${derivedCss[entryCss] ?? ''}`

  return {
    isReadOnlyDemo,
    canWrite,
    stats,
    workspaces,
    hasWorkspaces: !isEmptyWorkspaces,
    isEmptyWorkspaces,
    showExploreDemo: isEmptyWorkspaces && demoTenant !== undefined && String(demoTenant.id ?? '') !== tenant,
    activity,
    workspaceHeadVariant: u.createWsOpen || isEmptyWorkspaces ? 'default' : 'primary',
    workspaceEmptyVariant: u.createWsOpen ? 'default' : 'primary',
    previewWsSlug,
    workspaceTitle: wsTitle,
    projects: wsProjects,
    hasProjects: !isEmptyProjects,
    isEmptyProjects,
    presetCards,
    selectedPreset,
    projectKindOptions: [
      { id: 'app', label: tConsole(locale, 'project.kindApp') },
      { id: 'library', label: tConsole(locale, 'project.kindLibrary') }
    ],
    themeModeOptions: [
      { id: 'global-style', label: tConsole(locale, 'project.themeGlobal') },
      { id: 'style-hooks', label: tConsole(locale, 'project.themeHooks') },
      { id: 'hybrid', label: tConsole(locale, 'project.themeHybrid') }
    ],
    entryCssOptions: [
      { id: 'root.css', label: 'root.css' },
      { id: 'main.css', label: 'main.css' }
    ],
    derivedManifestPreview,
    projectHeadVariant: u.createProjOpen || isEmptyProjects ? 'default' : 'primary',
    projectEmptyVariant: u.createProjOpen ? 'default' : 'primary',
    previewProjSlug,
    effectiveTenantName,
    workspaceRows: workspaces.map((ws) => ({
      id: ws.id,
      title: ws.title,
      slug: ws.id,
      count: `${projects.filter((p) => p.workspace === ws.id).length} ${tConsole(locale, 'nav.projects')}`,
      href: `/t/${encodeURIComponent(tenant)}/w/${encodeURIComponent(ws.id)}`
    })),
    projectRows: wsProjects.map((proj) => ({
      id: proj.id,
      title: proj.title,
      slug: `${workspace}/${proj.id}`,
      preset: proj.preset,
      href: `/t/${encodeURIComponent(tenant)}/w/${encodeURIComponent(workspace)}/p/${encodeURIComponent(proj.id)}`
    }))
  }
}

export default defineDerive({
  reads: ['session', 'ui', 'catalog', 'forms'],
  compute: 'computeHomeView'
})
