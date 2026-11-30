/**
 * Reactive derivation for Workspace Home (3-col project cards + activity) and 3-step Create Project
 * wizard.
 */
import { defineDerive } from '@migaia/part-host'
import type { ITianshuActivityItem, ITianshuPresetCard } from '@migaia/part-plugin-shadcn'
import { formatAuditSentence } from '../helpers/audit-format.ts'
import { formatRelativeTime } from '../helpers/format.ts'
import { deriveSlugFromTitle } from '../helpers/nav.ts'
import { buildProjectManifestPreview } from '../helpers/project-manifest.ts'
import { tConsole } from '../messages/console.ts'

/** Computes Workspace Home 3-column project cards, recent activity, and 3-step wizard state. */
export function computeWorkspaceView(stores: {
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
  const rootMe = c.me as
    | ({ readonly output?: Record<string, unknown> } & Record<string, unknown>)
    | undefined
  const tenants = (rootMe?.output?.tenants ?? rootMe?.tenants ?? []) as readonly Record<
    string,
    unknown
  >[]
  const matched = tenants.find((t) => t.id === tenant)
  const canWrite = !(matched?.name === 'Demo' || tenant === 'demo' || matched?.role === 'viewer')

  const rawWs = Array.isArray(c.workspaces)
    ? (c.workspaces as readonly Record<string, unknown>[])
    : []
  const rawProj = Array.isArray(c.projects)
    ? (c.projects as readonly Record<string, unknown>[])
    : []
  const wsTitle =
    rawWs.find((w) => w.id === workspace && typeof w.title === 'string' && w.title.trim() !== '')
      ?.title ?? workspace
  const wsProjects = rawProj
    .filter((p) => typeof p.id === 'string' && p.id !== '')
    .map((p) => ({
      id: String(p.id),
      title: typeof p.title === 'string' && p.title.trim() !== '' ? p.title.trim() : String(p.id),
      workspace: typeof p.workspace === 'string' ? p.workspace : workspace,
      preset: typeof p.preset === 'string' ? p.preset : 'dev'
    }))
    .filter((p) => p.workspace === workspace || workspace === '')

  const presetCards: ITianshuPresetCard[] = [
    { id: 'nova-zinc', title: tConsole(locale, 'preset.cardAdminTitle'), description: tConsole(locale, 'preset.cardAdminDesc') },
    { id: 'tianshu-default', title: tConsole(locale, 'preset.cardLandingTitle'), description: tConsole(locale, 'preset.cardLandingDesc') },
    { id: 'blank', title: tConsole(locale, 'preset.cardBlankTitle'), description: tConsole(locale, 'preset.cardBlankDesc') }
  ]
  const seenPreset = new Set(presetCards.map((p) => p.id))
  for (const item of Array.isArray(c.presets) ? (c.presets as readonly Record<string, unknown>[]) : []) {
    const id = typeof item.id === 'string' ? item.id.trim() : ''
    if (id === '' || seenPreset.has(id)) continue
    seenPreset.add(id)
    presetCards.push({ id, title: typeof item.name === 'string' && item.name.trim() !== '' ? item.name.trim() : id, description: id })
  }

  const previewProjSlug =
    String(f.newProjectId ?? '').trim() ||
    (String(f.newProjectTitle ?? '').trim() !== ''
      ? deriveSlugFromTitle(String(f.newProjectTitle ?? ''), 'proj')
      : 'project')
  const selectedPreset = String(f.newProjectPreset || presetCards[0]?.id || 'nova-zinc')
  const derivedManifestPreview = buildProjectManifestPreview(
    tenant,
    previewProjSlug,
    selectedPreset,
    f
  )
  const isEmptyProjects = wsProjects.length === 0
  const createProjStep = u.createProjStep === 2 || u.createProjStep === 3 ? u.createProjStep : 1

  const nameLookup = new Map<string, string>()
  for (const w of rawWs) {
    if (typeof w.id === 'string' && typeof w.title === 'string' && w.title.trim() !== '') nameLookup.set(w.id, w.title.trim())
  }
  for (const p of wsProjects) nameLookup.set(p.id, p.title)
  const recentActivity: readonly ITianshuActivityItem[] = (
    Array.isArray(c.audit) ? (c.audit as readonly Record<string, unknown>[]) : []
  )
    .slice(0, 5)
    .map((rec, i) => ({
      id: typeof rec.id === 'string' ? rec.id : `ws-act-${i}`,
      title: formatAuditSentence(rec as never, locale, nameLookup),
      when: formatRelativeTime(
        (rec.createdAt ?? rec.at ?? rec.timestamp) as string | number | undefined,
        locale
      ).relative,
      tone: i === 0 ? 'accent' : undefined
    }))

  return {
    canWrite,
    workspaceTitle: String(wsTitle),
    projects: wsProjects,
    hasProjects: !isEmptyProjects,
    isEmptyProjects,
    presetCards,
    selectedPreset,
    derivedManifestPreview,
    previewProjSlug,
    recentActivity,
    createProjStep,
    isStep1: createProjStep === 1,
    isStep2: createProjStep === 2,
    isStep3: createProjStep === 3,
    wizardAdvancedOpen: u.wizardAdvancedOpen === true,
    nextWizardAdvancedOpen: u.wizardAdvancedOpen !== true,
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
    projectHeadVariant: u.createProjOpen || isEmptyProjects ? 'default' : 'primary',
    projectEmptyVariant: u.createProjOpen ? 'default' : 'primary',
    projectRows: wsProjects.map((proj) => {
      const envTag =
        proj.preset === 'prod'
          ? tConsole(locale, 'builds.envProd')
          : proj.preset === 'staging'
            ? tConsole(locale, 'builds.envStaging')
            : proj.preset === 'dev'
              ? tConsole(locale, 'builds.envDev')
              : proj.preset
      return {
        id: proj.id,
        title: proj.title,
        slug: `${workspace}/${proj.id}`,
        preset: proj.preset,
        statusLabel: `${tConsole(locale, 'org.wsHealthy')} · ${envTag}`,
        statusTone: 'success',
        href: `/t/${encodeURIComponent(tenant)}/w/${encodeURIComponent(workspace)}/p/${encodeURIComponent(proj.id)}`
      }
    })
  }
}

export default defineDerive({
  reads: ['session', 'ui', 'catalog', 'forms'],
  compute: 'computeWorkspaceView'
})
