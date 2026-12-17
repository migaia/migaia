/**
 * Reactive derivation for the four-step new-project wizard (basics, preset, toolchain, styles),
 * opened from a workspace page; the project is created in that workspace.
 */
import { defineDerive, normalizeUiLocale } from '@migaia/part-host'
import { openWorkspaceMonorepo } from '../helpers/wizard-workspace.ts'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import type { ITianshuPresetCard } from '@migaia/part-plugin-shadcn'
import { tConsole } from '../messages/console.ts'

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
  bunFormatTool: 'bun fmt',
  bunCheckTool: 'bun check',
  aliasPatternExample: '@/*',
  aliasTargetExample: './*',
  registryUrlExample: 'https://registry.npmjs.org/',
  registryTokenExample: 'NPM_TOKEN',
  gitKeyExample: 'core.autocrlf',
  gitValueExample: 'false'
} as const

/** Wizard steps, first to last, with the message keys of their label and dialog description. */
const WIZARD_STEPS = [
  { value: 1, label: 'wizard.step1', description: 'wizard.step1Desc' },
  { value: 2, label: 'wizard.step2', description: 'wizard.step2Desc' },
  { value: 3, label: 'wizard.stepToolchain', description: 'wizard.step3Desc' },
  { value: 4, label: 'wizard.step3', description: 'wizard.step4Desc' },
  { value: 5, label: 'wizard.stepRepo', description: 'wizard.step5Desc' }
] as const

/**
 * Steps of a project in a monorepo workspace: basic info, preset and style. The root owns the
 * toolchain and repository settings, so those steps drop out and style becomes step 3.
 */
const MONOREPO_STEPS = [
  { value: 1, label: 'wizard.step1', description: 'wizard.step1Desc' },
  { value: 2, label: 'wizard.step2', description: 'wizard.step2Desc' },
  { value: 3, label: 'wizard.step3', description: 'wizard.step4Desc' }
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
  /** Whether the open workspace is a monorepo root whose packages share its toolchain. */
  const inMonorepo = openWorkspaceMonorepo(c) !== undefined
  /** Steps of this wizard. */
  const wizardSteps = inMonorepo ? MONOREPO_STEPS : WIZARD_STEPS
  const createProjStep = wizardSteps.find((step) => step.value === u.createProjStep)?.value ?? 1
  return {
    presetCards,
    createProjStep,
    steps: wizardSteps.map((step) => ({
      value: step.value,
      label: tConsole(locale, step.label),
      testId: `wizard-step-${step.value}-btn`
    })),
    stepDescription: tConsole(
      locale,
      wizardSteps.find((step) => step.value === createProjStep)?.description ?? 'wizard.step1Desc'
    ),
    isStep1: createProjStep === 1,
    isStep2: createProjStep === 2,
    isStep3: createProjStep === 3,
    isStep4: createProjStep === 4,
    isStep5: createProjStep === 5,
    notMonorepo: !inMonorepo,
    styleStep: inMonorepo ? 3 : 4,
    isToolchainStep: !inMonorepo && createProjStep === 3,
    isLastStep: createProjStep === wizardSteps.length,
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
