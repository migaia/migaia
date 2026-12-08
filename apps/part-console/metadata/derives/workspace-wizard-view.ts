/** Reactive derivation for the 3-step Create Project wizard inside Workspace Home. */
import { defineDerive, normalizeUiLocale } from '@migaia/part-host'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import type { ITianshuPresetCard } from '@migaia/part-plugin-shadcn'
import { deriveSlugFromTitle } from '../helpers/nav.ts'
import { buildProjectManifestPreview } from '../helpers/project-manifest.ts'
import { tConsole } from '../messages/console.ts'

/** Computes preset cards, manifest preview, step flags, and option lists for the wizard. */
export function computeWorkspaceWizardView(stores: {
  readonly session: Record<string, unknown>
  readonly ui: Record<string, unknown>
  readonly catalog: Record<string, unknown>
  readonly forms: Record<string, unknown>
}) {
  const s = stores.session
  const u = stores.ui
  const c = stores.catalog
  const f = stores.forms
  const locale = normalizeUiLocale(s.locale, CONSOLE_DEFAULT_LOCALE)
  const tenant = String(s.activeTenant ?? '')
  const presetCards: ITianshuPresetCard[] = [
    {
      id: 'nova-zinc',
      title: tConsole(locale, 'preset.cardAdminTitle'),
      description: tConsole(locale, 'preset.cardAdminDesc')
    },
    {
      id: 'tianshu-default',
      title: tConsole(locale, 'preset.cardLandingTitle'),
      description: tConsole(locale, 'preset.cardLandingDesc')
    },
    {
      id: 'blank',
      title: tConsole(locale, 'preset.cardBlankTitle'),
      description: tConsole(locale, 'preset.cardBlankDesc')
    }
  ]
  const seenPreset = new Set(presetCards.map((p) => p.id))
  for (const item of Array.isArray(c.presets)
    ? (c.presets as readonly Record<string, unknown>[])
    : []) {
    const id = typeof item.id === 'string' ? item.id.trim() : ''
    if (id === '' || seenPreset.has(id)) continue
    seenPreset.add(id)
    presetCards.push({
      id,
      title: typeof item.name === 'string' && item.name.trim() !== '' ? item.name.trim() : id,
      description: id
    })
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
    f,
    u.newProjectKind
  )
  const createProjStep = u.createProjStep === 2 || u.createProjStep === 3 ? u.createProjStep : 1
  return {
    presetCards,
    selectedPreset,
    derivedManifestPreview,
    previewProjSlug,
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
    ]
  }
}

export default defineDerive({
  reads: ['session', 'ui', 'catalog', 'forms'],
  compute: 'computeWorkspaceWizardView'
})
