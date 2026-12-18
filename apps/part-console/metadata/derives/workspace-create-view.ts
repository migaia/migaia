/**
 * View of the new-workspace page. A plain workspace is one step whose button creates it. A monorepo
 * workspace adds two guided steps after the basics, the toolchain and then the repository and
 * private settings, because its root owns those settings for every package in it.
 */
import { defineDerive, normalizeUiLocale } from '@migaia/part-host'
import { formatMessage } from '@migaia/part-runtime'
import { deriveSlugFromTitle } from '../helpers/nav.ts'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import { tConsole } from '../messages/console.ts'

/**
 * Product name of the monorepo switch. It is the tool term itself, kept out of the message catalogs
 * so the Chinese copy stays free of English words.
 */
const MONOREPO_NAME = 'Monorepo'

/** Steps of a monorepo workspace, with the message keys of their label and page description. */
const MONOREPO_STEPS = [
  { value: 1, label: 'wizard.step1', description: 'dialog.createWorkspaceDesc' },
  { value: 2, label: 'wizard.stepToolchain', description: 'workspace.stepToolchainDesc' },
  { value: 3, label: 'wizard.stepRepo', description: 'workspace.stepRepoDesc' }
] as const

/** Computes the steps, step flags, button label and scope placeholder of the page. */
export function computeWorkspaceCreateView(stores: {
  readonly session: Record<string, unknown>
  readonly ui: Record<string, unknown>
  readonly forms: Record<string, unknown>
}) {
  const locale = normalizeUiLocale(stores.session.locale, CONSOLE_DEFAULT_LOCALE)
  /** Whether the page creates a monorepo root. */
  const monorepoOn = stores.forms.newWorkspaceMonorepo === true
  /** Current step; a plain workspace stays on the first. */
  const step = monorepoOn
    ? (MONOREPO_STEPS.find((s) => s.value === stores.ui.createWsStep)?.value ?? 1)
    : 1
  /** Workspace name typed so far. */
  const title = String(stores.forms.newWorkspaceTitle ?? '').trim()
  /** Workspace id the scope defaults to: the typed id, else the one derived from the name. */
  const slug =
    String(stores.forms.newWorkspaceId ?? '').trim() ||
    (title === '' ? '' : deriveSlugFromTitle(title, 'ws'))
  return {
    monorepoOn,
    notMonorepo: !monorepoOn,
    monorepoName: MONOREPO_NAME,
    // A plain workspace lists its only step, so turning Monorepo on adds steps without moving the form.
    steps: (monorepoOn ? MONOREPO_STEPS : MONOREPO_STEPS.slice(0, 1)).map((s) => ({
      value: s.value,
      label: tConsole(locale, s.label),
      testId: `ws-step-${s.value}-btn`
    })),
    isWsStep2: step === 2,
    isWsStep3: step === 3,
    notWsStep1: step !== 1,
    description: tConsole(
      locale,
      MONOREPO_STEPS[step - 1]?.description ?? 'dialog.createWorkspaceDesc'
    ),
    submitLabel: tConsole(locale, monorepoOn ? 'wizard.nextBtn' : 'workspace.createBtn'),
    scopePlaceholder: formatMessage(tConsole(locale, 'workspace.scopeExample'), {
      scope: slug || 'acme'
    })
  }
}

export default defineDerive({
  reads: ['session', 'ui', 'forms'],
  compute: 'computeWorkspaceCreateView'
})
