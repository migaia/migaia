/**
 * Reactive derivation for the four-step new-project wizard (basics, preset, toolchain, styles),
 * opened from the organization home or a workspace page.
 */
import { defineDerive, normalizeUiLocale } from '@migaia/part-host'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import type { ITianshuPresetCard } from '@migaia/part-plugin-shadcn'
import { deriveSlugFromTitle } from '../helpers/nav.ts'
import { tConsole } from '../messages/console.ts'
import {
  NEW_WORKSPACE,
  resolveWizardWorkspace,
  routeWorkspaceOf,
  workspaceIdsOf
} from '../helpers/wizard-workspace.ts'

/**
 * Package managers the wizard offers, in display order; the ids the service's `applyScaffold`
 * accepts. Their labels are the tools' own names.
 */
const PACKAGE_MANAGER_OPTIONS = [
  { id: 'pnpm', label: 'pnpm' },
  { id: 'npm', label: 'npm' },
  { id: 'bun', label: 'bun' },
  { id: 'aube', label: 'aube' }
] as const

/**
 * Tool names and alias examples the toolchain step shows as they are written in code; they are
 * names, not copy, so they stay out of the translated messages.
 */
const TOOLCHAIN_TEXT = {
  lintTool: 'oxlint',
  formatTool: 'oxfmt',
  aliasPatternExample: '@/*',
  aliasTargetExample: './*'
} as const

/** Wizard steps, first to last, with the message keys of their label and dialog description. */
const WIZARD_STEPS = [
  { value: 1, label: 'wizard.step1', description: 'wizard.step1Desc' },
  { value: 2, label: 'wizard.step2', description: 'wizard.step2Desc' },
  { value: 3, label: 'wizard.stepToolchain', description: 'wizard.step3Desc' },
  { value: 4, label: 'wizard.step3', description: 'wizard.step4Desc' }
] as const

/** Computes preset cards, manifest preview, step flags, and option lists for the wizard. */
export function computeWorkspaceWizardView(stores: {
  readonly session: Record<string, unknown>
  readonly ui: Record<string, unknown>
  readonly catalog: Record<string, unknown>
}) {
  const s = stores.session
  const u = stores.ui
  const c = stores.catalog
  const locale = normalizeUiLocale(s.locale, CONSOLE_DEFAULT_LOCALE)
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
  const createProjStep = WIZARD_STEPS.find((step) => step.value === u.createProjStep)?.value ?? 1
  /** Workspace records of the organization. */
  const rawWs = Array.isArray(c.workspaces)
    ? (c.workspaces as readonly Record<string, unknown>[])
    : []
  /** Workspace open in the route; empty on the organization home. */
  const openWorkspace = routeWorkspaceOf(c.currentPath)
  /** Workspace the form starts on: the open one, else the first, else a new one. */
  const defaultWorkspace = resolveWizardWorkspace(undefined, openWorkspace, workspaceIdsOf(rawWs))
  return {
    presetCards,
    createProjStep,
    steps: WIZARD_STEPS.map((step) => ({
      value: step.value,
      label: tConsole(locale, step.label),
      testId: `wizard-step-${step.value}-btn`
    })),
    stepDescription: tConsole(
      locale,
      WIZARD_STEPS.find((step) => step.value === createProjStep)?.description ?? 'wizard.step1Desc'
    ),
    formDefaults: {
      newProjectWorkspace: defaultWorkspace,
      newProjectScope: openWorkspace === '' ? '' : deriveSlugFromTitle(openWorkspace, 'app')
    },
    isStep1: createProjStep === 1,
    isStep2: createProjStep === 2,
    isStep3: createProjStep === 3,
    isStep4: createProjStep === 4,
    workspaceOptions: [
      ...rawWs
        .filter((ws) => typeof ws.id === 'string' && ws.id !== '')
        .map((ws) => ({
          id: String(ws.id),
          label:
            typeof ws.title === 'string' && ws.title.trim() !== '' ? ws.title.trim() : String(ws.id)
        })),
      { id: NEW_WORKSPACE, label: tConsole(locale, 'project.newWorkspaceOption') }
    ],
    packageManagerOptions: PACKAGE_MANAGER_OPTIONS,
    ...TOOLCHAIN_TEXT,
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
  reads: ['session', 'ui', 'catalog'],
  compute: 'computeWorkspaceWizardView'
})
