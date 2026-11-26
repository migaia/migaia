/**
 * Runtime i18n and Intl formatting helpers (`@migaia/part-runtime`).
 *
 * Provides parameterized message formatting (with `{name}`, `{count, number}`, and ICU-style
 * `{count, plural, =0 {...} one {...} other {...}}`), `Intl.RelativeTimeFormat`,
 * `Intl.DateTimeFormat`, `Intl.NumberFormat`, and error-code-to-message-key resolution so apps
 * never hand-code locale lookup tables.
 */

/** Parameter values accepted by `formatMessage`. */
export type IMessageParams = Readonly<Record<string, string | number | boolean | null | undefined>>

/** Locale-keyed message catalog (`{ zh: { key: '...' }, en: { key: '...' } }`). */
export type IMessageCatalog = Readonly<Record<string, Readonly<Record<string, string>>>>

/** Time unit thresholds in ascending seconds for `formatRelativeTime` (compile-time constant). */
const RELATIVE_UNITS: readonly {
  readonly unit: Intl.RelativeTimeFormatUnit
  readonly seconds: number
}[] = [
  { unit: 'year', seconds: 31_536_000 },
  { unit: 'month', seconds: 2_592_000 },
  { unit: 'week', seconds: 604_800 },
  { unit: 'day', seconds: 86_400 },
  { unit: 'hour', seconds: 3_600 },
  { unit: 'minute', seconds: 60 },
  { unit: 'second', seconds: 1 }
]

/** Normalizes a date input (`string | number | Date`) into epoch milliseconds. */
function toEpochMs(date: string | number | Date): number {
  if (typeof date === 'number') return date
  if (date instanceof Date) return date.getTime()
  return Date.parse(date)
}

/** Formats a numeric value using `Intl.NumberFormat`. */
export function formatNumber(
  value: number,
  locale: string,
  options?: Intl.NumberFormatOptions
): string {
  return new Intl.NumberFormat(locale, options).format(value)
}

/** Formats a date/time value using `Intl.DateTimeFormat`. */
export function formatDateTime(
  date: string | number | Date,
  locale: string,
  options?: Intl.DateTimeFormatOptions
): string {
  /** Parsed epoch milliseconds. */
  const ms = toEpochMs(date)
  if (!Number.isFinite(ms)) return String(date)
  return new Intl.DateTimeFormat(locale, options).format(new Date(ms))
}

/**
 * Formats a timestamp relative to `now` (default `Date.now()`) via `Intl.RelativeTimeFormat`
 * (`numeric: 'auto'`). Never uses hardcoded locale word tables.
 */
export function formatRelativeTime(
  date: string | number | Date,
  locale: string,
  now: number = Date.now()
): string {
  /** Target epoch milliseconds. */
  const targetMs = toEpochMs(date)
  if (!Number.isFinite(targetMs)) return String(date)
  /** Signed delta in seconds (negative = past, positive = future). */
  const diffSeconds = Math.round((targetMs - now) / 1000)
  /** Absolute delta in seconds. */
  const absSeconds = Math.abs(diffSeconds)
  /** Formatter instance for `locale`. */
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' })
  // Bounded compile-time constant (`RELATIVE_UNITS` has 7 entries).
  for (const entry of RELATIVE_UNITS) {
    if (absSeconds >= entry.seconds || entry.unit === 'second') {
      const value = Math.trunc(diffSeconds / entry.seconds)
      return rtf.format(value, entry.unit)
    }
  }
  return rtf.format(0, 'second')
}

/** Parses plural branches (`=0 {none} one {# item} other {# items}`) from an ICU plural body. */
function parsePluralBranches(body: string): ReadonlyMap<string, string> {
  /** Extracted selector -> branch template map. */
  const branches = new Map<string, string>()
  /** Cursor index scanning `body` once in O(n). */
  let i = 0
  while (i < body.length) {
    while (i < body.length && /\s/.test(body[i] as string)) i += 1
    if (i >= body.length) break
    /** Selector start offset. */
    const keyStart = i
    while (i < body.length && !/[\s{]/.test(body[i] as string)) i += 1
    /** Selector name (`=0`, `one`, `other`, etc.). */
    const selector = body.slice(keyStart, i)
    while (i < body.length && /\s/.test(body[i] as string)) i += 1
    if (body[i] !== '{') break
    i += 1
    /** Content start offset after `{`. */
    const contentStart = i
    /** Brace nesting depth inside the branch content. */
    let depth = 1
    while (i < body.length && depth > 0) {
      if (body[i] === '{') depth += 1
      else if (body[i] === '}') depth -= 1
      i += 1
    }
    /** Extracted branch template text. */
    const content = body.slice(contentStart, i - 1)
    if (selector.length > 0) branches.set(selector, content)
  }
  return branches
}

/** Finds the matching closing `}` for an opening `{` at `openIdx` in `template`. */
function findMatchingBrace(template: string, openIdx: number): number {
  /** Current nesting depth. */
  let depth = 0
  for (let i = openIdx; i < template.length; i += 1) {
    if (template[i] === '{') depth += 1
    else if (template[i] === '}') {
      depth -= 1
      if (depth === 0) return i
    }
  }
  return -1
}

/**
 * Formats a message template with `{name}`, `{count, number}`, and ICU plural syntax (`{count,
 * plural, =0 {No items} one {# item} other {# items}}`) in O(n) time.
 */
export function formatMessage(template: string, params?: IMessageParams, locale = 'en'): string {
  if (params === undefined || !template.includes('{')) return template
  /** Output segments joined once at the end for O(n) assembly. */
  const out: string[] = []
  /** Current scan cursor in `template`. */
  let cursor = 0
  while (cursor < template.length) {
    /** Next `{` placeholder offset. */
    const open = template.indexOf('{', cursor)
    if (open < 0) {
      out.push(template.slice(cursor))
      break
    }
    if (open > cursor) out.push(template.slice(cursor, open))
    /** Matching `}` offset. */
    const close = findMatchingBrace(template, open)
    if (close < 0) {
      out.push(template.slice(open))
      break
    }
    /** Inner expression inside `{...}`. */
    const expr = template.slice(open + 1, close).trim()
    /** First comma separating parameter name from formatter type. */
    const firstComma = expr.indexOf(',')
    if (firstComma < 0) {
      const val = params[expr]
      out.push(val === undefined || val === null ? `{${expr}}` : String(val))
    } else {
      const name = expr.slice(0, firstComma).trim()
      const rest = expr.slice(firstComma + 1).trim()
      const rawVal = params[name]
      if (rest === 'number' && typeof rawVal === 'number') {
        out.push(formatNumber(rawVal, locale))
      } else if (rest.startsWith('plural,')) {
        const num = typeof rawVal === 'number' ? rawVal : Number(rawVal ?? 0)
        const branches = parsePluralBranches(rest.slice('plural,'.length))
        const exact = branches.get(`=${num}`)
        const rule = new Intl.PluralRules(locale).select(num)
        const chosen = exact ?? branches.get(rule) ?? branches.get('other') ?? ''
        const formattedCount = formatNumber(num, locale)
        out.push(formatMessage(chosen.replaceAll('#', formattedCount), params, locale))
      } else {
        out.push(rawVal === undefined || rawVal === null ? `{${name}}` : String(rawVal))
      }
    }
    cursor = close + 1
  }
  return out.join('')
}

/**
 * Looks up `key` in `catalog` for `locale` (falling back to `en`, then `zh`, then `key`) and
 * formats it with `params`.
 */
export function resolveCatalogMessage(
  catalog: IMessageCatalog,
  locale: string,
  key: string,
  params?: IMessageParams
): string {
  /** Resolved template string. */
  const template = catalog[locale]?.[key] ?? catalog.en?.[key] ?? catalog.zh?.[key] ?? key
  return formatMessage(template, params, locale)
}

/**
 * Resolves a registered error code (e.g. `AUTH_FORBIDDEN`) to a localized message key
 * (`error.AUTH_FORBIDDEN`) in `catalog`, falling back to `fallbackKey` with `{ code }`.
 */
export function resolveErrorMessage(
  catalog: IMessageCatalog,
  locale: string,
  code: string,
  fallbackKey = 'error.generic'
): string {
  /** Direct error message key for `code`. */
  const directKey = `error.${code}`
  const direct = catalog[locale]?.[directKey] ?? catalog.en?.[directKey] ?? catalog.zh?.[directKey]
  if (direct !== undefined) return formatMessage(direct, { code }, locale)
  return resolveCatalogMessage(catalog, locale, fallbackKey, { code })
}
