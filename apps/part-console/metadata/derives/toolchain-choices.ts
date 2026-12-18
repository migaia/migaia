/**
 * Choice cards of the toolchain step, shared by the new-project wizard and the new monorepo
 * workspace: one group per job (package manager, linting, formatting, type checking), each picking
 * exactly one tool. Bun's own tools are offered only for a bun project, oxlint's type check only
 * when oxlint lints, and a monorepo root does not offer npm.
 */
import { defineDerive, normalizeUiLocale } from '@migaia/part-host'
import { formatMessage } from '@migaia/part-runtime'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import { tConsole, type IConsoleMessageKey } from '../messages/console.ts'

/** Form field values the choices depend on, bound through `$field` params. */
type IToolchainChoicesParams = {
  /** Chosen package manager. */
  readonly packageManager?: unknown
  /** Chosen linter: `oxlint` or `none`. */
  readonly linter?: unknown
}

/** One choice card: its value, the tool name, a line under it, a test id and whether it is off. */
type IToolChoice = {
  readonly id: string
  readonly title: string
  readonly description: string
  readonly testId: string
  readonly disabled: boolean
}

/**
 * Package managers and the version each pins, as the service pins them; names and versions are
 * written as in code, not translated. Fixed list of four.
 */
const PACKAGE_MANAGERS = [
  { id: 'pnpm', version: '12.11.2' },
  { id: 'bun', version: '1.4.5' },
  { id: 'aube', version: '1.21.0' },
  { id: 'npm', version: '11.13.0' }
] as const

/** Tool names shown as card titles; they are names, not copy. */
const TOOL_NAMES = {
  oxlint: 'oxlint',
  oxfmt: 'oxfmt',
  bunFmt: 'bun fmt',
  tsc: 'tsc',
  bunCheck: 'bun check'
} as const

/** One card of a tool group. */
function choice(
  group: string,
  id: string,
  title: string,
  description: string,
  disabled = false
): IToolChoice {
  return { id, title, description, testId: `tool-${group}-${id}`, disabled }
}

/** Message `key` in `locale`. */
function copy(locale: string, key: IConsoleMessageKey): string {
  return tConsole(locale, key)
}

/** Whether the open dialog creates a monorepo workspace, whose root cannot use npm. */
function forMonorepoRoot(stores: IToolchainChoicesStores): boolean {
  return stores.ui.createWsOpen === true && stores.forms.newWorkspaceMonorepo === true
}

/** Stores the choices read. */
type IToolchainChoicesStores = {
  readonly session: Record<string, unknown>
  readonly ui: Record<string, unknown>
  readonly forms: Record<string, unknown>
}

/** The four choice groups for the current package manager and linter. */
export function computeToolchainChoices(
  stores: IToolchainChoicesStores,
  params: IToolchainChoicesParams = {}
) {
  const locale = normalizeUiLocale(stores.session.locale, CONSOLE_DEFAULT_LOCALE)
  /** Whether bun's own tools can be picked. */
  const bun = params.packageManager === 'bun'
  /** Whether oxlint lints, so its type check can be picked. */
  const linted = params.linter !== 'none'
  /** Line under a bun tool while bun is not the package manager. */
  const bunOnly = copy(locale, 'tool.bunOnly')
  /** Package managers this dialog offers. */
  const managers = forMonorepoRoot(stores)
    ? PACKAGE_MANAGERS.filter((manager) => manager.id !== 'npm')
    : PACKAGE_MANAGERS
  return {
    packageManagerChoices: managers.map((manager) =>
      choice('pm', manager.id, manager.id, manager.version)
    ),
    lintChoices: [
      choice('lint', 'oxlint', TOOL_NAMES.oxlint, copy(locale, 'tool.oxlintDesc')),
      choice('lint', 'none', copy(locale, 'tool.none'), copy(locale, 'tool.noLintDesc'))
    ],
    formatChoices: [
      choice('fmt', 'oxfmt', TOOL_NAMES.oxfmt, copy(locale, 'tool.oxfmtDesc')),
      choice(
        'fmt',
        'bun',
        TOOL_NAMES.bunFmt,
        bun ? copy(locale, 'tool.bunFmtDesc') : bunOnly,
        !bun
      ),
      choice('fmt', 'none', copy(locale, 'tool.none'), copy(locale, 'tool.noFormatDesc'))
    ],
    checkChoices: [
      choice('check', 'tsc', TOOL_NAMES.tsc, copy(locale, 'tool.tscDesc')),
      choice(
        'check',
        'bun',
        TOOL_NAMES.bunCheck,
        bun ? copy(locale, 'tool.bunCheckDesc') : bunOnly,
        !bun
      ),
      choice(
        'check',
        'oxlint',
        formatMessage(copy(locale, 'tool.oxlintCheck'), { oxlint: TOOL_NAMES.oxlint }),
        linted ? copy(locale, 'tool.oxlintCheckDesc') : copy(locale, 'tool.needsLint'),
        !linted
      )
    ]
  }
}

export default defineDerive({
  reads: ['session', 'ui', 'forms'],
  compute: 'computeToolchainChoices'
})
