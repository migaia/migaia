/**
 * Reactive derivation for the new-project wizard's repeatable rows (path aliases, package
 * registries, git settings) and the toolchain copy that names files and tools.
 */
import { defineDerive, normalizeUiLocale } from '@migaia/part-host'
import { formatMessage } from '@migaia/part-runtime'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import {
  nextRowKey,
  rowsOf,
  type IAliasRow,
  type IGitRow,
  type IRegistryRow
} from '../helpers/wizard-config.ts'
import {
  aliasRowErrors,
  gitRowErrors,
  registryRowErrors,
  type IRowProblem
} from '../helpers/wizard-rows.ts'
import { tConsole, type IConsoleMessageKey } from '../messages/console.ts'

/**
 * Names the toolchain copy mentions (files, tools, config keys), filled into the messages'
 * `{placeholders}`: they are written as in code, not translated, so they stay out of the messages.
 */
const COPY_NAMES = {
  file: 'tsconfig',
  field: 'paths',
  bundler: 'Vite',
  viteOption: 'resolve.alias',
  lint: 'oxlint',
  oxfmt: 'oxfmt',
  bunFmt: 'bun fmt',
  bunCheck: 'bun check',
  bunConfig: 'bunfig.toml',
  typecheckScript: 'typecheck',
  npmrc: '.npmrc',
  scopeExample: '@acme',
  env: 'NPM_TOKEN',
  envRef: '${NPM_TOKEN}',
  managers: 'npm, pnpm, bun, aube',
  http: 'http://',
  https: 'https://',
  gitconfig: '.gitconfig',
  prepareScript: 'prepare',
  keyForm: 'section.name',
  gitKeyExample: 'core.autocrlf',
  gitSubExample: 'branch.main.rebase'
} as const

/** Message `key` in `locale` with the toolchain names filled in. */
function namedCopy(locale: string, key: IConsoleMessageKey): string {
  return formatMessage(tConsole(locale, key), COPY_NAMES)
}

/** Toolchain copy whose messages name files and tools, ready for the wizard to show. */
function wizardCopy(locale: string) {
  return {
    aliasLabelText: namedCopy(locale, 'project.aliasLabel'),
    aliasHintText: formatMessage(tConsole(locale, 'project.aliasDesc'), {
      ...COPY_NAMES,
      file: 'tsconfig.json'
    }),
    toolsHintText: namedCopy(locale, 'project.toolsDesc'),
    bunFormatDescText: namedCopy(locale, 'project.bunFormatDesc'),
    bunCheckDescText: namedCopy(locale, 'project.bunCheckDesc'),
    registryLabelText: namedCopy(locale, 'project.registryLabel'),
    registryHintText: namedCopy(locale, 'project.registryDesc'),
    registryScopePlaceholderText: namedCopy(locale, 'wizard.registryScopePlaceholder'),
    gitLabelText: namedCopy(locale, 'project.gitLabel'),
    gitHintText: namedCopy(locale, 'project.gitDesc')
  }
}

/**
 * Alias, registry and git rows of the wizard as the template shows them: their values, numbered
 * accessible labels, the problem of each row, whether each list may be submitted, and the key of
 * the next added row.
 */
function wizardRows(u: Readonly<Record<string, unknown>>, locale: string) {
  const aliases = rowsOf<IAliasRow>(u.wizardAliases)
  const registries = rowsOf<IRegistryRow>(u.wizardRegistries)
  const gits = rowsOf<IGitRow>(u.wizardGitConfig)
  const aliasErrors = aliasRowErrors(aliases)
  const registryErrors = registryRowErrors(registries)
  const gitErrors = gitRowErrors(gits)
  /** Accessible name of every remove button. */
  const removeLabel = tConsole(locale, 'wizard.removeRow')
  return {
    aliasRows: aliases.map((row, i) => ({
      ...row,
      patternLabel: `${tConsole(locale, 'project.aliasPatternLabel')} ${i + 1}`,
      targetLabel: `${tConsole(locale, 'project.aliasTargetLabel')} ${i + 1}`,
      removeLabel,
      ...rowError(aliasErrors[i], locale)
    })),
    registryRows: registries.map((row, i) => ({
      ...row,
      scopeLabel: `${tConsole(locale, 'project.registryScopeLabel')} ${i + 1}`,
      urlLabel: `${tConsole(locale, 'project.registryUrlLabel')} ${i + 1}`,
      tokenLabel: `${tConsole(locale, 'project.registryTokenLabel')} ${i + 1}`,
      removeLabel,
      ...rowError(registryErrors[i], locale)
    })),
    gitRows: gits.map((row, i) => ({
      ...row,
      nameLabel: `${tConsole(locale, 'project.gitKeyLabel')} ${i + 1}`,
      valueLabel: `${tConsole(locale, 'project.gitValueLabel')} ${i + 1}`,
      removeLabel,
      ...rowError(gitErrors[i], locale)
    })),
    hasRegistryRows: registries.length > 0,
    hasGitRows: gits.length > 0,
    aliasesValid: aliasErrors.every((error) => error === ''),
    repoConfigValid: [...registryErrors, ...gitErrors].every((error) => error === ''),
    nextRowKey: nextRowKey(u)
  }
}

/** Shown problem of one row: its text and whether there is one. */
function rowError(key: IRowProblem | undefined, locale: string) {
  return { error: key ? namedCopy(locale, key) : '', hasError: Boolean(key) }
}

/** Computes the wizard's rows, their problems and the toolchain copy for the session language. */
export function computeWizardConfigView(stores: {
  readonly session: Record<string, unknown>
  readonly ui: Record<string, unknown>
}) {
  const locale = normalizeUiLocale(stores.session.locale, CONSOLE_DEFAULT_LOCALE)
  return { ...wizardRows(stores.ui, locale), ...wizardCopy(locale) }
}

export default defineDerive({
  reads: ['session', 'ui'],
  compute: 'computeWizardConfigView'
})
