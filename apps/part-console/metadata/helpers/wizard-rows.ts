/**
 * Checks of the new-project wizard's repeatable rows. Each returns the message key of every row's
 * problem (`''` for none), mirroring what the service accepts, so the wizard shows a problem next
 * to its row before submitting.
 */
import { defineHelper } from '@migaia/part-host'
import type { IConsoleMessageKey } from '../messages/console.ts'
import type { IAliasRow, IGitRow, IRegistryRow } from './wizard-config.ts'

/** Message key of a row's problem, or `''` when the row is fine. */
export type IRowProblem = IConsoleMessageKey | ''

/** Trimmed text of a row field. */
function trimmed(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

/** Npm scope without or with its `@`, as the service accepts it. */
export const NPM_SCOPE_PATTERN = /^@?[a-z0-9~][a-z0-9._~-]*$/

/** Environment variable name, as the service accepts it for a registry token. */
const ENV_NAME_PATTERN = /^[A-Z_][A-Z0-9_]*$/

/** Git key `section.name` or `section.subsection.name`, as the service accepts it. */
const GIT_KEY_PATTERN = /^[A-Za-z][A-Za-z0-9-]*(\.[^\s"\\]+)?\.[A-Za-z][A-Za-z0-9-]*$/

/**
 * Message keys of the problems of each alias row (`''` for none), in row order: a target without an
 * alias, a target that does not start at `./` or leaves the project, or an alias listed twice.
 */
export function aliasRowErrors(rows: readonly IAliasRow[]): readonly IRowProblem[] {
  /** Aliases seen in earlier rows. */
  const seen = new Set<string>()
  return rows.map((row) => {
    const pattern = trimmed(row.pattern)
    const target = trimmed(row.target)
    if (pattern === '') return target === '' ? '' : 'wizard.aliasPatternMissing'
    if (/\s/.test(pattern)) return 'project.aliasPatternInvalid'
    if (target !== '' && (!target.startsWith('./') || target.split('/').includes('..')))
      return 'project.aliasTargetInvalid'
    if (seen.has(pattern)) return 'wizard.aliasDuplicate'
    seen.add(pattern)
    return ''
  })
}

/**
 * Message keys of the problems of each registry row (`''` for none), in row order: an address that
 * is not http(s), a malformed scope, a token that is not a variable name, or a scope listed twice.
 * A blank row has none; it is left out on submit.
 */
export function registryRowErrors(rows: readonly IRegistryRow[]): readonly IRowProblem[] {
  /** Scopes seen in earlier rows; `''` is the default registry. */
  const seen = new Set<string>()
  return rows.map((row) => {
    const url = trimmed(row.url)
    const scope = trimmed(row.scope).replace(/^@/, '')
    const token = trimmed(row.tokenEnv)
    if (url === '' && scope === '' && token === '') return ''
    if (!isHttpUrl(url)) return 'wizard.registryUrlInvalid'
    if (scope !== '' && !NPM_SCOPE_PATTERN.test(scope)) return 'wizard.registryScopeInvalid'
    if (token !== '' && !ENV_NAME_PATTERN.test(token)) return 'wizard.registryTokenInvalid'
    if (seen.has(scope)) return 'wizard.registryDuplicate'
    seen.add(scope)
    return ''
  })
}

/** Whether `url` parses as an http or https address. */
function isHttpUrl(url: string): boolean {
  if (!URL.canParse(url)) return false
  const protocol = new URL(url).protocol
  return protocol === 'https:' || protocol === 'http:'
}

/** Message keys of the problems of each git row (`''` for none): a key that is not section.name. */
export function gitRowErrors(rows: readonly IGitRow[]): readonly IRowProblem[] {
  return rows.map((row) => {
    const name = trimmed(row.name)
    if (name === '') return trimmed(row.value) === '' ? '' : 'wizard.gitKeyInvalid'
    return GIT_KEY_PATTERN.test(name) ? '' : 'wizard.gitKeyInvalid'
  })
}

export default defineHelper({})
