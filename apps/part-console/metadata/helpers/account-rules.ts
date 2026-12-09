/** Account rules shared by the auth pages and the profile page (`<= 80` lines). */
import { PASSWORD_MIN_LENGTH } from '@migaia/part-contract/commands'
import { defineHelper } from '@migaia/part-host'
import { formatMessage } from '@migaia/part-runtime'
import { tConsole } from '../messages/console.ts'

/** Signed-in account fields the profile page edits. */
export type IAccountUser = {
  readonly displayName: string
  /** User record version a profile update must name. */
  readonly version: number
  /** Default organization; empty when none is set or the user left it. */
  readonly defaultTenant: string
}

/**
 * Field error for `password` when it is shorter than the service contract allows, else `''`. Every
 * password form checks it before sending, so none accepts a password the service refuses.
 */
export function passwordLengthError(locale: string, password: string): string {
  return password.length < PASSWORD_MIN_LENGTH
    ? formatMessage(tConsole(locale, 'auth.errSignupPasswordShort'), { min: PASSWORD_MIN_LENGTH })
    : ''
}

/**
 * Browser names by user-agent marker, first match wins: Edge and Opera also carry `Chrome/`, and
 * Chrome also carries `Safari/`. A fixed table of five, so the scan is constant work.
 */
const BROWSERS: readonly (readonly [RegExp, string])[] = [
  [/Edg\//, 'Edge'],
  [/OPR\//, 'Opera'],
  [/Firefox\//, 'Firefox'],
  [/Chrome\//, 'Chrome'],
  [/Safari\//, 'Safari']
]

/**
 * System names by user-agent marker, first match wins: iPadOS and iOS agents say `like Mac OS X`,
 * Android agents say `Linux`. A fixed table of five.
 */
const SYSTEMS: readonly (readonly [RegExp, string])[] = [
  [/iPhone|iPad/, 'iOS'],
  [/Android/, 'Android'],
  [/Windows/, 'Windows'],
  [/Mac OS X|Macintosh/, 'macOS'],
  [/Linux/, 'Linux']
]

/** Name of the first entry of `table` whose marker `agent` carries, else `''`. */
function firstMatch(table: readonly (readonly [RegExp, string])[], agent: string): string {
  return table.find(([marker]) => marker.test(agent))?.[1] ?? ''
}

/**
 * Short device name of a session, e.g. `Chrome · macOS`, read from its user agent; `''` when the
 * agent names neither a known browser nor a known system.
 */
export function deviceName(agent: string): string {
  return [firstMatch(BROWSERS, agent), firstMatch(SYSTEMS, agent)]
    .filter((p) => p !== '')
    .join(' · ')
}

/** Account fields of an `auth.me` answer (with or without its `output` envelope). */
export function accountUser(raw: unknown): IAccountUser {
  /** Answer body. */
  const body = ((raw as { readonly output?: unknown } | undefined)?.output ?? raw) as
    | { readonly user?: Readonly<Record<string, unknown>>; readonly defaultTenant?: unknown }
    | undefined
  return {
    displayName: typeof body?.user?.displayName === 'string' ? body.user.displayName : '',
    version: typeof body?.user?.version === 'number' ? body.user.version : 0,
    defaultTenant: typeof body?.defaultTenant === 'string' ? body.defaultTenant : ''
  }
}

export default defineHelper({})
