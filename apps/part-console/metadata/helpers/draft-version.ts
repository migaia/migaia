/** Sends versioned project draft commands against the current draft version. */
import { defineHelper, normalizeUiLocale } from '@migaia/part-host'
import { tConsole } from '../messages/console.ts'
import { projectCoords, workspaceCommandPath } from './action-utils.ts'
import { localizeCatalogError, type ICatalogErrorEnvelope } from './error-messages.ts'
import { CONSOLE_DEFAULT_LOCALE } from './preferences.ts'

/** Catalog operations the history effects use. */
export type IHistoryCatalog = {
  draftVersion(a: {
    readonly tenant: string
    readonly workspace: string
    readonly project: string
  }): Promise<unknown>
  mutate(a: {
    readonly path: string
    readonly payload: Readonly<Record<string, unknown>>
  }): Promise<unknown>
}

/**
 * Sends `command` with the project's current draft version as `expectedVersion`. Returns the
 * localized failure of either request, or `undefined` on success.
 */
export async function sendVersioned(
  catalog: IHistoryCatalog,
  session: Record<string, unknown>,
  command: string,
  input: Readonly<Record<string, unknown>>
): Promise<string | undefined> {
  /** UI locale. */
  const locale = normalizeUiLocale(session.locale, CONSOLE_DEFAULT_LOCALE)
  /** Project coordinates. */
  const coords = projectCoords(session)
  /** Current draft version or a failure envelope. */
  const current = (await catalog.draftVersion(coords)) as
    | (ICatalogErrorEnvelope & { readonly version?: number })
    | undefined
  if (typeof current?.version !== 'number')
    return localizeCatalogError(current, locale) ?? tConsole(locale, 'common.actionFailed')
  /** Command answer. */
  const res = (await catalog.mutate({
    path: workspaceCommandPath(coords, command),
    payload: { project: coords.project, expectedVersion: current.version, ...input }
  })) as ICatalogErrorEnvelope | undefined
  return localizeCatalogError(res, locale)
}

export default defineHelper({})
