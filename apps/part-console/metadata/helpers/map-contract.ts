/** Pure contract row formatter and path sanitizer for the Project Map node inspector. */
import { defineHelper } from '@migaia/part-host'
import type { ITianshuContractRow } from '@migaia/part-plugin-shadcn'
import { tConsole, type IConsoleMessageKey } from '../messages/console.ts'

/** Internal contract fields omitted from user-facing inspector rows. */
const INTERNAL_CONTRACT_KEYS: ReadonlySet<string> = new Set([
  'kind',
  'id',
  'origin',
  'source',
  'config'
])

/** Maps raw contract property names to localized console message keys. */
const CONTRACT_FIELD_KEYS: Readonly<Record<string, IConsoleMessageKey>> = {
  path: 'map.contractPath',
  file: 'map.contractFile',
  route: 'map.contractRoute',
  onMount: 'map.contractOnMount',
  slots: 'map.contractSlots'
}

/** Strips any host absolute path prefix as defense-in-depth before rendering file paths. */
export function sanitizeLocationPath(raw: string | undefined): string | undefined {
  if (!raw) return undefined
  const trimmed = raw.trim()
  if (trimmed === '') return undefined
  const pkgMatch = /\/(?:packages|apps)\/([^/]+)\/(.+)$/.exec(trimmed)
  if (pkgMatch) return `${pkgMatch[1]}/${pkgMatch[2]}`
  if (trimmed.startsWith('/') || /^[A-Za-z]:[\\/]/.test(trimmed)) {
    const parts = trimmed.split(/[\\/]/).filter(Boolean)
    return parts.slice(-3).join('/')
  }
  return trimmed
}

/** Formats one contract property value cleanly without dumping raw JSON blobs. */
function formatContractScalar(v: unknown): string {
  if (Array.isArray(v)) return v.map((x) => String(x)).join(', ')
  if (typeof v === 'object' && v !== null) {
    return Object.entries(v as Record<string, unknown>)
      .filter(([, iv]) => iv !== undefined && iv !== null && typeof iv !== 'object')
      .map(([ik, iv]) => `${ik}: ${String(iv)}`)
      .join(' · ')
  }
  return String(v)
}

/** Resolves a localized contract row label for `fieldKey` via `messages/console.ts`. */
function localizeContractField(fieldKey: string, locale: string): string {
  const msgKey = CONTRACT_FIELD_KEYS[fieldKey]
  return msgKey !== undefined ? tConsole(locale, msgKey) : fieldKey
}

/** Projects raw contract entries into sanitized, localized inspector rows. */
export function buildContractRows(
  rawContract: Record<string, unknown> | undefined,
  locale: string
): readonly ITianshuContractRow[] {
  const contractRows: ITianshuContractRow[] = []
  if (rawContract == null) return contractRows
  for (const [key, value] of Object.entries(rawContract)) {
    if (value === undefined || value === null || INTERNAL_CONTRACT_KEYS.has(key)) continue
    const formatted =
      key === 'path' || key === 'file'
        ? (sanitizeLocationPath(String(value)) ?? '')
        : formatContractScalar(value)
    if (formatted !== '') {
      contractRows.push({
        id: key,
        label: localizeContractField(key, locale),
        value: formatted
      })
    }
  }
  return contractRows
}

export default defineHelper({})
