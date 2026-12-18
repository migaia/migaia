/** What policies still ask before the staged build may reach production, and who can act on it. */
import { defineDerive, normalizeUiLocale } from '@migaia/part-host'
import { formatMessage } from '@migaia/part-runtime'
import { blockerPolicy, blockerText } from '../helpers/policy-blockers.ts'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import { parseMe } from '../helpers/shell-parse.ts'
import { stagedBuildOf, type IReleaseApproval } from '../helpers/staged-build.ts'
import { tConsole, type IConsoleMessageKey } from '../messages/console.ts'

/** Texts of the approval dialog: title and submit label of each mode. */
const DIALOG: Readonly<
  Record<string, { readonly title: IConsoleMessageKey; readonly submit: IConsoleMessageKey }>
> = {
  request: { title: 'policy.requestTitle', submit: 'policy.requestBtn' },
  approve: { title: 'policy.approveTitle', submit: 'policy.approveBtn' },
  reject: { title: 'policy.rejectTitle', submit: 'policy.rejectBtn' }
}

/** Sentence about the approval of a build by status: who, and what they wrote. */
const APPROVAL: Readonly<Record<string, IConsoleMessageKey>> = {
  requested: 'policy.requestedBy',
  approved: 'policy.approvedBy',
  rejected: 'policy.rejectedBy'
}

/** Line about `approval`; empty without one. */
function approvalLineOf(approval: IReleaseApproval | undefined, locale: string): string {
  /** Sentence of the status. */
  const key = APPROVAL[String(approval?.status)]
  if (approval === undefined || key === undefined) return ''
  /** Whether nobody has decided yet. */
  const isOpen = approval.status === 'requested'
  /** Who acted last. */
  const line = formatMessage(tConsole(locale, key), {
    name: String((isOpen ? approval.requestedByName : approval.decidedByName) ?? '')
  })
  /** What they wrote. */
  const note = String((isOpen ? approval.note : approval.decisionNote) ?? '')
  return note === '' ? line : formatMessage(tConsole(locale, 'policy.withNote'), { line, note })
}

/** Computes the release panel, the promote button and the approval dialog of the builds page. */
export function computeReleaseGateView(stores: {
  readonly session: Record<string, unknown>
  readonly ui: Record<string, unknown>
  readonly catalog: Record<string, unknown>
}) {
  const locale = normalizeUiLocale(stores.session.locale, CONSOLE_DEFAULT_LOCALE)
  const staged = stagedBuildOf(stores.catalog)
  const blockers = staged?.blockers ?? []
  const approval = staged?.approval
  const isBlocked = blockers.length > 0
  // After a reload only the loaded user record names the reader; until then nobody can decide.
  const self = String(stores.session.userId ?? '') || parseMe(stores.catalog.me).userId
  const isOpen = approval?.status === 'requested'
  const dialog = DIALOG[String(stores.ui.approvalMode)] ?? DIALOG.request!
  return {
    isShown: staged !== undefined && !staged.isLive && (isBlocked || approval !== undefined),
    isBlocked,
    cannotPromote: staged === undefined || isBlocked,
    title: tConsole(locale, isBlocked ? 'policy.blockedTitle' : 'policy.readyTitle'),
    reasons: blockers.map((blocker, index) => ({
      id: `${blocker.code}-${index}`,
      text: blockerText(blocker, locale),
      policy: blockerPolicy(blocker, locale)
    })),
    approvalLine: approvalLineOf(approval, locale),
    canRequest: blockers.some(
      ({ code }) => code === 'approvalNeeded' || code === 'approvalRejected'
    ),
    canDecide: isOpen && staged?.isAdmin === true && self !== '' && approval?.requestedBy !== self,
    dialogTitle: tConsole(locale, dialog.title),
    dialogSubmit: tConsole(locale, dialog.submit)
  }
}

export default defineDerive({
  reads: ['session', 'ui', 'catalog'],
  compute: 'computeReleaseGateView'
})
