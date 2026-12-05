/**
 * Atomic i18n message catalog and node `$t` binding editor (`@migaia/part-host`): updates an
 * existing `$t` key in `messages/<unit>.ts` in place, or allocates a collision-free key, writes its
 * localized entries, and binds the node's prop or ARIA attribute to `{ $t: key }` in one undoable
 * command (`set-i18n-text`).
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseSync } from 'oxc-parser'
import {
  cloneJson,
  locateNode,
  requireString,
  type IMutablePage,
  type IMutablePageNode
} from './edit-tree.ts'
import { createHostError, HostErrorCode } from './error-code.ts'
import { isI18nRef, type IPage } from './scan.ts'
import { readModule } from './static-read.ts'
import { LAYOUT_PAGE_PREFIX } from './node-layout.ts'
import { hostErrorText } from './text.ts'
import { openLayoutTreePage, type ILayoutTreeTarget } from './unit-files.ts'

/**
 * Target bound to a `$t` message key: a node prop or ARIA attribute (`nodeId` required), a page
 * text (`kind: 'page'`, no node): its `title` or its `description` meta, or a text argument of an
 * event-chain step (`kind: 'step'`, `nodeId` required): argument `name` of the step reached from
 * `node.on[event]` by `path` (for example `['steps', 0, 'then', 1]`). A prop target with a `path`
 * addresses a text nested in the prop value instead: `path` walks from `node.props[name]` and its
 * last element names the text (for example `columns` with `[1, 'header']`).
 */
export type II18nEditTarget = {
  readonly kind: 'prop' | 'aria' | 'page' | 'step'
  readonly name: string
  /** Event whose chain holds the step (`kind: 'step'` only). */
  readonly event?: string
  /**
   * Keys and indexes from the event's chain to the step (`kind: 'step'`), or from the prop value to
   * the nested text (`kind: 'prop'`, optional).
   */
  readonly path?: readonly (string | number)[]
}

/** Page texts `set-i18n-text` can bind with `target.kind: 'page'`. */
export const PAGE_TEXT_TARGETS = {
  title: 'title',
  description: 'description'
} as const

/** One page text bindable to a message. */
export type IPageTextTarget = keyof typeof PAGE_TEXT_TARGETS

/** Messages unit that holds unprefixed `$t` keys and receives new keys by default. */
const DEFAULT_MESSAGES_UNIT = 'common'

/** Mutable `document.meta` entry of a page, as read from JSON. */
type IMutableMetaEntry = Record<string, unknown> & { name?: unknown; content?: unknown }

/** Captured pre-edit state of a node prop or ARIA attribute for exact 1-step undo. */
export type II18nPreviousTarget = {
  readonly exists: boolean
  readonly value?: unknown
}

/** Result returned by `executeSetI18nText` matching `IEditCommandResult`. */
export type ISetI18nTextResult = {
  readonly ok: true
  readonly command: 'set-i18n-text'
  readonly file: string
  readonly files: readonly string[]
  readonly page?: string
  readonly affectedIds?: readonly string[]
  readonly messageKey: string
  readonly messageUnitId: string
  readonly messageFile: string
  readonly previousValues: Readonly<Record<string, string | null>>
  readonly previousTarget?: II18nPreviousTarget
}

/** Parsed static catalog object span and mutable `{ [locale]: { [key]: string } }` table. */
type IParsedCatalogModule = {
  readonly source: string
  readonly start: number
  readonly end: number
  readonly catalogs: Record<string, Record<string, string>>
}

/** Extracts a static property key name from an oxc AST `Identifier` or string `Literal`. */
function astStaticKey(node: Record<string, unknown> | undefined): string | undefined {
  if (node === undefined) return undefined
  if (node.type === 'Identifier' && typeof node.name === 'string') return node.name
  if (
    (node.type === 'Literal' || node.type === 'StringLiteral') &&
    typeof node.value === 'string'
  ) {
    return node.value
  }
  return undefined
}

/** Extracts a static string value from an oxc AST string literal or no-expression template literal. */
function astStaticString(node: Record<string, unknown> | undefined): string | undefined {
  if (node === undefined) return undefined
  if (
    (node.type === 'Literal' || node.type === 'StringLiteral') &&
    typeof node.value === 'string'
  ) {
    return node.value
  }
  if (
    node.type === 'TemplateLiteral' &&
    Array.isArray(node.expressions) &&
    node.expressions.length === 0 &&
    Array.isArray(node.quasis) &&
    node.quasis.length === 1
  ) {
    const quasi = node.quasis[0] as { readonly value?: { readonly cooked?: unknown } }
    if (typeof quasi.value?.cooked === 'string') return quasi.value.cooked
  }
  return undefined
}

/** Unwraps `as const`, `satisfies`, and parenthesized expressions to their inner expression. */
function unwrapExpression(
  node: Record<string, unknown> | undefined
): Record<string, unknown> | undefined {
  /** Active AST cursor walked iteratively. */
  let cur = node
  while (
    cur !== undefined &&
    (cur.type === 'TSAsExpression' ||
      cur.type === 'TSSatisfiesExpression' ||
      cur.type === 'ParenthesizedExpression')
  ) {
    cur = cur.expression as Record<string, unknown> | undefined
  }
  return cur
}

/** Finds the exported `ObjectExpression` matching `exportName` in a parsed messages module. */
function findCatalogObjectNode(
  program: Record<string, unknown>,
  exportName: string
): Record<string, unknown> | undefined {
  /** Top-level program statements. */
  const body = Array.isArray(program.body) ? (program.body as Record<string, unknown>[]) : []
  for (const stmt of body) {
    if (stmt.type !== 'ExportNamedDeclaration') continue
    const decl = stmt.declaration as Record<string, unknown> | undefined
    if (decl?.type !== 'VariableDeclaration' || !Array.isArray(decl.declarations)) continue
    for (const rawVar of decl.declarations as Record<string, unknown>[]) {
      const id = rawVar.id as Record<string, unknown> | undefined
      if (id?.type !== 'Identifier' || id.name !== exportName) continue
      const inner = unwrapExpression(rawVar.init as Record<string, unknown> | undefined)
      if (inner?.type === 'ObjectExpression') return inner
    }
  }
  return undefined
}

/** Parses an existing `messages/<unit>.ts` file and extracts its literal catalog object and span. */
function parseMessageCatalogModule(file: string): IParsedCatalogModule {
  /** UTF-8 source text of the messages module. */
  const source = readFileSync(file, 'utf8')
  /** Static define metadata revealing the exported `catalogs` identifier. */
  const modMeta = readModule(file)
  /** Exported variable name holding `{ [locale]: { [key]: string } }`. */
  const exportName =
    typeof modMeta.define?.config?.catalogs === 'string' &&
    modMeta.define.config.catalogs.length > 0
      ? modMeta.define.config.catalogs
      : undefined
  if (exportName === undefined) {
    throw createHostError(HostErrorCode.CONFIG_NOT_LITERAL, hostErrorText.configNotLiteral(file))
  }
  /** Parsed oxc AST for exact span replacement. */
  const { program, errors } = parseSync(file, source)
  if (errors.length > 0) {
    throw createHostError(
      HostErrorCode.PARSE_FAILED,
      hostErrorText.parseFailed(file, errors[0].message)
    )
  }
  /** Target catalog `ObjectExpression` AST node. */
  const objNode = findCatalogObjectNode(program as unknown as Record<string, unknown>, exportName)
  if (
    objNode === undefined ||
    typeof objNode.start !== 'number' ||
    typeof objNode.end !== 'number' ||
    !Array.isArray(objNode.properties)
  ) {
    throw createHostError(HostErrorCode.CONFIG_NOT_LITERAL, hostErrorText.configNotLiteral(file))
  }
  /** Extracted mutable locale -> key -> message string table. */
  const catalogs: Record<string, Record<string, string>> = {}
  for (const rawLocaleProp of objNode.properties as Record<string, unknown>[]) {
    if (rawLocaleProp.type !== 'Property' || rawLocaleProp.computed === true) {
      throw createHostError(HostErrorCode.CONFIG_NOT_LITERAL, hostErrorText.configNotLiteral(file))
    }
    const locale = astStaticKey(rawLocaleProp.key as Record<string, unknown> | undefined)
    const localeVal = unwrapExpression(rawLocaleProp.value as Record<string, unknown> | undefined)
    if (
      locale === undefined ||
      localeVal?.type !== 'ObjectExpression' ||
      !Array.isArray(localeVal.properties)
    ) {
      throw createHostError(HostErrorCode.CONFIG_NOT_LITERAL, hostErrorText.configNotLiteral(file))
    }
    /** Mutable key -> message map for `locale`. */
    const entries: Record<string, string> = {}
    for (const rawEntry of localeVal.properties as Record<string, unknown>[]) {
      if (rawEntry.type !== 'Property' || rawEntry.computed === true) {
        throw createHostError(
          HostErrorCode.CONFIG_NOT_LITERAL,
          hostErrorText.configNotLiteral(file)
        )
      }
      const msgKey = astStaticKey(rawEntry.key as Record<string, unknown> | undefined)
      const msgVal = astStaticString(rawEntry.value as Record<string, unknown> | undefined)
      if (msgKey === undefined || msgVal === undefined) {
        throw createHostError(
          HostErrorCode.CONFIG_NOT_LITERAL,
          hostErrorText.configNotLiteral(file)
        )
      }
      entries[msgKey] = msgVal
    }
    catalogs[locale] = entries
  }
  return { source, start: objNode.start, end: objNode.end, catalogs }
}

/** Formats a locale-keyed message catalog object into clean deterministic TypeScript source. */
function formatCatalogObject(
  catalogs: Readonly<Record<string, Readonly<Record<string, string>>>>
): string {
  /** Formatted locale property blocks. */
  const localeBlocks: string[] = []
  for (const [locale, dict] of Object.entries(catalogs)) {
    /** Identifier-safe or quoted locale key. */
    const locKey = /^[A-Za-z_$][\w$]*$/.test(locale) ? locale : JSON.stringify(locale)
    /** Formatted message entry lines for `locale`. */
    const entryLines: string[] = []
    for (const [key, val] of Object.entries(dict)) {
      entryLines.push(`    ${JSON.stringify(key)}: ${JSON.stringify(val)}`)
    }
    if (entryLines.length === 0) {
      localeBlocks.push(`  ${locKey}: {}`)
    } else {
      localeBlocks.push(`  ${locKey}: {\n${entryLines.join(',\n')}\n  }`)
    }
  }
  return localeBlocks.length === 0 ? '{}' : `{\n${localeBlocks.join(',\n')}\n}`
}

/** Formats a brand-new `messages/<unitId>.ts` module source when no messages unit exists yet. */
function renderNewMessagesModule(
  unitId: string,
  catalogs: Readonly<Record<string, Readonly<Record<string, string>>>>
): string {
  /** Safe exported identifier derived from `unitId`. */
  const exportName = `${unitId.replace(/[^a-zA-Z0-9]+(.)/g, (_m, ch: string) => ch.toUpperCase()).replace(/[^a-zA-Z0-9_$]/g, '') || 'common'}Messages`
  return [
    `import { defineMessages } from '@migaia/part-host'`,
    '',
    `/** Localized message catalog for "${unitId}". */`,
    `export const ${exportName} = ${formatCatalogObject(catalogs)} as const`,
    '',
    `export default defineMessages({`,
    `  defaultLocale: 'en',`,
    `  catalogs: '${exportName}'`,
    `})`,
    ''
  ].join('\n')
}

/** Lists existing project message unit ids under `<projectRoot>/messages/*.ts`. */
function listProjectMessageUnits(projectRoot: string): string[] {
  /** Project `messages/` directory path. */
  const dir = join(projectRoot, 'messages')
  if (!existsSync(dir)) return []
  /** Discovered unit ids without `.ts` extension. */
  const out: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith('.ts')) continue
    out.push(entry.name.slice(0, -3))
  }
  return out
}

/** Finds the lexicographically smallest non-empty string in `items` in O(n) without sorting. */
function minLexString(items: readonly string[]): string | undefined {
  /** Smallest candidate seen so far. */
  let best: string | undefined
  for (const item of items) {
    if (best === undefined || item < best) best = item
  }
  return best
}

/** Checks whether `messages/<unitId>.ts` statically defines `key` in any locale catalog. */
function messageUnitContainsKey(file: string, key: string): boolean {
  /** Statically extracted define metadata and literals for `file`. */
  const modMeta = readModule(file)
  const exportName =
    typeof modMeta.define?.config?.catalogs === 'string' &&
    modMeta.define.config.catalogs.length > 0
      ? modMeta.define.config.catalogs
      : undefined
  if (exportName === undefined) return false
  const rawCatalogs = modMeta.literals?.get(exportName)
  if (rawCatalogs === null || typeof rawCatalogs !== 'object' || Array.isArray(rawCatalogs)) {
    return false
  }
  for (const rawDict of Object.values(rawCatalogs as Readonly<Record<string, unknown>>)) {
    if (rawDict === null || typeof rawDict !== 'object' || Array.isArray(rawDict)) continue
    if (Object.hasOwn(rawDict, key)) return true
  }
  return false
}

/** Resolves which `messages/<unitId>.ts` owns an existing bare key or should receive a new key. */
function resolveMessageUnitId(
  projectRoot: string,
  explicitUnitId: string | undefined,
  existingBareKey: string | undefined
): string {
  if (explicitUnitId !== undefined && explicitUnitId.length > 0) return explicitUnitId
  /** All message unit ids currently present in `projectRoot/messages/`. */
  const units = listProjectMessageUnits(projectRoot)
  if (existingBareKey !== undefined) {
    for (const unitId of units) {
      const file = join(projectRoot, 'messages', `${unitId}.ts`)
      if (messageUnitContainsKey(file, existingBareKey)) return unitId
    }
  }
  if (units.includes(DEFAULT_MESSAGES_UNIT)) return DEFAULT_MESSAGES_UNIT
  return minLexString(units) ?? DEFAULT_MESSAGES_UNIT
}

/** Checks whether `leafKey` exists in any locale of `catalogs`. */
function catalogHasKey(
  catalogs: Readonly<Record<string, Readonly<Record<string, string>>>>,
  leafKey: string
): boolean {
  for (const dict of Object.values(catalogs)) {
    if (Object.hasOwn(dict, leafKey)) return true
  }
  return false
}

/** Allocates a collision-free leaf message key based on `baseKey` within `catalogs`. */
function allocateMessageKey(
  baseKey: string,
  catalogs: Readonly<Record<string, Readonly<Record<string, string>>>>
): string {
  if (!catalogHasKey(catalogs, baseKey)) return baseKey
  /** Monotonic numeric suffix avoiding collisions with existing entries. */
  let suffix = 2
  while (catalogHasKey(catalogs, `${baseKey}-${suffix}`)) suffix += 1
  return `${baseKey}-${suffix}`
}

/** Validates and normalizes `payload.values` (`Record<string, string | null>`). */
function parseLocaleValues(raw: unknown): Readonly<Record<string, string | null>> {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    throw createHostError(
      HostErrorCode.EDIT_INVALID_COMMAND,
      hostErrorText.editInvalidCommand('set-i18n-text', 'missing required object "values"')
    )
  }
  /** Validated locale -> value (`string | null`) map. */
  const out: Record<string, string | null> = {}
  /** Number of locale entries validated. */
  let count = 0
  for (const [locale, val] of Object.entries(raw as Readonly<Record<string, unknown>>)) {
    if (locale.trim().length === 0) continue
    if (typeof val !== 'string' && val !== null) {
      throw createHostError(
        HostErrorCode.EDIT_INVALID_COMMAND,
        hostErrorText.editInvalidCommand(
          'set-i18n-text',
          `values["${locale}"] must be a string or null`
        )
      )
    }
    out[locale] = val
    count += 1
  }
  if (count === 0) {
    throw createHostError(
      HostErrorCode.EDIT_INVALID_COMMAND,
      hostErrorText.editInvalidCommand('set-i18n-text', '"values" must contain at least one locale')
    )
  }
  return out
}

/** Validates optional `payload.target` (`{ kind: 'prop' | 'aria', name: string }`). */
function parseTargetSpec(raw: unknown): II18nEditTarget | undefined {
  if (raw === undefined || raw === null) return undefined
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    throw createHostError(
      HostErrorCode.EDIT_INVALID_COMMAND,
      hostErrorText.editInvalidCommand('set-i18n-text', '"target" must be an object')
    )
  }
  const rec = raw as Readonly<Record<string, unknown>>
  if (rec.kind !== 'prop' && rec.kind !== 'aria' && rec.kind !== 'page' && rec.kind !== 'step') {
    throw createHostError(
      HostErrorCode.EDIT_INVALID_COMMAND,
      hostErrorText.editInvalidCommand(
        'set-i18n-text',
        'target.kind must be "prop", "aria", "page" or "step"'
      )
    )
  }
  if (typeof rec.name !== 'string' || rec.name.trim().length === 0) {
    throw createHostError(
      HostErrorCode.EDIT_INVALID_COMMAND,
      hostErrorText.editInvalidCommand('set-i18n-text', 'target.name must be a non-empty string')
    )
  }
  if (rec.kind === 'page' && !Object.hasOwn(PAGE_TEXT_TARGETS, rec.name.trim())) {
    throw createHostError(
      HostErrorCode.EDIT_INVALID_COMMAND,
      hostErrorText.editInvalidCommand(
        'set-i18n-text',
        `page target name must be one of: ${Object.keys(PAGE_TEXT_TARGETS).join(', ')}`
      )
    )
  }
  if (rec.kind === 'step') return parseStepTarget(rec, rec.name.trim())
  if (rec.kind === 'prop' && rec.path !== undefined)
    return parsePropPathTarget(rec, rec.name.trim())
  return { kind: rec.kind, name: rec.name.trim() }
}

/** True for a path element: a non-empty key or a non-negative integer index. */
function isPathElement(value: unknown): value is string | number {
  return (
    (typeof value === 'string' && value.length > 0) ||
    (typeof value === 'number' && Number.isInteger(value) && value >= 0)
  )
}

/** Validates the `event` and `path` of a step target. */
function parseStepTarget(rec: Readonly<Record<string, unknown>>, name: string): II18nEditTarget {
  if (
    typeof rec.event !== 'string' ||
    rec.event.length === 0 ||
    !Array.isArray(rec.path) ||
    rec.path.length === 0 ||
    !rec.path.every(isPathElement)
  ) {
    throw createHostError(
      HostErrorCode.EDIT_INVALID_COMMAND,
      hostErrorText.editInvalidCommand(
        'set-i18n-text',
        'a step target needs "event" and a non-empty "path" of keys and indexes'
      )
    )
  }
  return { kind: 'step', name, event: rec.event, path: rec.path as readonly (string | number)[] }
}

/** Validates the `path` of a prop target that addresses a text nested in the prop value. */
function parsePropPathTarget(
  rec: Readonly<Record<string, unknown>>,
  name: string
): II18nEditTarget {
  if (!Array.isArray(rec.path) || rec.path.length === 0 || !rec.path.every(isPathElement)) {
    throw createHostError(
      HostErrorCode.EDIT_INVALID_COMMAND,
      hostErrorText.editInvalidCommand(
        'set-i18n-text',
        'a prop target "path" must be a non-empty list of keys and indexes'
      )
    )
  }
  return { kind: 'prop', name, path: rec.path as readonly (string | number)[] }
}

/**
 * Object or array holding the nested text of a prop target with a path, walked from
 * `node.props[name]` along every path element but the last; throws `EDIT_TARGET_NOT_FOUND` when an
 * element is missing or the end is not an object or array.
 */
function propPathHolder(node: IMutablePageNode, target: II18nEditTarget): Record<string, unknown> {
  /** Path elements leading to the holder. */
  const path = target.path ?? []
  /** Current value along the path. */
  let current: unknown = node.props?.[target.name]
  for (let i = 0; i < path.length - 1; i++) {
    current =
      current !== null && typeof current === 'object'
        ? (current as Record<string | number, unknown>)[path[i] as string | number]
        : undefined
  }
  if (current === null || typeof current !== 'object') {
    throw createHostError(
      HostErrorCode.EDIT_TARGET_NOT_FOUND,
      hostErrorText.editTargetNotFound('prop', `${node.id}.props.${target.name}.${path.join('.')}`)
    )
  }
  return current as Record<string, unknown>
}

/** Key of the nested text in its holder: the last element of a prop target path. */
function propPathKey(target: II18nEditTarget): string {
  return String((target.path ?? [])[(target.path ?? []).length - 1])
}

/**
 * The step object a step target addresses, walked from `node.on[event]` along `path`; throws
 * `EDIT_TARGET_NOT_FOUND` when any element is missing or the end is not an object.
 */
function stepHolder(node: IMutablePageNode, target: II18nEditTarget): Record<string, unknown> {
  /** Current value along the path. */
  let current: unknown = (node.on as Record<string, unknown> | undefined)?.[target.event ?? '']
  for (const key of target.path ?? []) {
    current =
      current !== null && typeof current === 'object'
        ? (current as Record<string | number, unknown>)[key]
        : undefined
  }
  if (current === null || typeof current !== 'object' || Array.isArray(current)) {
    throw createHostError(
      HostErrorCode.EDIT_TARGET_NOT_FOUND,
      hostErrorText.editTargetNotFound(
        'step',
        `${node.id}.on.${target.event ?? ''}.${(target.path ?? []).join('.')}`
      )
    )
  }
  return current as Record<string, unknown>
}

/** Mutable `document.meta` list of a page, created when `create` is set. */
function pageMetaList(
  page: Record<string, unknown>,
  create: boolean
): IMutableMetaEntry[] | undefined {
  /** Existing `document` object of the page. */
  let doc = page.document as Record<string, unknown> | undefined
  if (doc === undefined) {
    if (!create) return undefined
    doc = page.document = {}
  }
  /** Existing meta list. */
  let meta = doc.meta as IMutableMetaEntry[] | undefined
  if (meta === undefined) {
    if (!create) return undefined
    meta = doc.meta = []
  }
  return meta
}

/** Reads the current value of a page text target (`title`, or the `description` meta content). */
function readPageTarget(page: Record<string, unknown>, name: string): II18nPreviousTarget {
  if (name === PAGE_TEXT_TARGETS.title) {
    return page.title === undefined
      ? { exists: false }
      : { exists: true, value: cloneJson(page.title) }
  }
  for (const entry of pageMetaList(page, false) ?? []) {
    if (entry.name === PAGE_TEXT_TARGETS.description && entry.content !== undefined)
      return { exists: true, value: cloneJson(entry.content) }
  }
  return { exists: false }
}

/**
 * Writes or deletes a page text target. The description lives in one `document.meta` entry named
 * `description`; it is updated in place, created when absent, and removed with empty containers.
 */
function writePageTarget(
  page: Record<string, unknown>,
  name: string,
  next: II18nPreviousTarget
): void {
  if (name === PAGE_TEXT_TARGETS.title) {
    if (next.exists) page.title = cloneJson(next.value)
    else delete page.title
    return
  }
  /** Meta list, created only when a value is written. */
  const meta = pageMetaList(page, next.exists)
  if (meta === undefined) return
  /** Index of the existing description entry, or -1. */
  let at = -1
  for (let i = 0; i < meta.length; i += 1) {
    if (meta[i].name === PAGE_TEXT_TARGETS.description) {
      at = i
      break
    }
  }
  if (next.exists) {
    if (at === -1)
      meta.push({ name: PAGE_TEXT_TARGETS.description, content: cloneJson(next.value) })
    else meta[at].content = cloneJson(next.value)
    return
  }
  if (at !== -1) meta.splice(at, 1)
  /** The page's document object, cleaned when the edit left it empty. */
  const doc = page.document as Record<string, unknown>
  if (meta.length === 0) delete doc.meta
  if (Object.keys(doc).length === 0) delete page.document
}

/** Reads the current value of `target` (`prop` or `aria`) from `node`. */
function readNodeTarget(node: IMutablePageNode, target: II18nEditTarget): II18nPreviousTarget {
  if (target.kind === 'prop' && target.path !== undefined) {
    /** Object or array holding the nested text. */
    const holder = propPathHolder(node, target)
    /** Key of the text in `holder`. */
    const key = propPathKey(target)
    return Object.hasOwn(holder, key)
      ? { exists: true, value: cloneJson(holder[key]) }
      : { exists: false }
  }
  /** Container map (`node.props`, `node.aria` or the step) inspected for `target.name`. */
  const bag =
    target.kind === 'step'
      ? stepHolder(node, target)
      : target.kind === 'prop'
        ? node.props
        : (node.aria as Record<string, unknown> | undefined)
  if (bag === undefined || !Object.hasOwn(bag, target.name)) {
    return { exists: false }
  }
  return { exists: true, value: cloneJson(bag[target.name]) }
}

/** Writes or deletes `target` on `node` according to `next` and cleans up empty bags. */
function writeNodeTarget(
  node: IMutablePageNode,
  target: II18nEditTarget,
  next: II18nPreviousTarget
): void {
  if (target.kind === 'step') {
    /** Step object holding the argument. */
    const step = stepHolder(node, target)
    if (next.exists) step[target.name] = cloneJson(next.value)
    else delete step[target.name]
    return
  }
  if (target.kind === 'prop' && target.path !== undefined) {
    /** Object or array holding the nested text. */
    const holder = propPathHolder(node, target)
    if (next.exists) holder[propPathKey(target)] = cloneJson(next.value)
    else delete holder[propPathKey(target)]
    return
  }
  if (target.kind === 'prop') {
    if (!next.exists) {
      if (node.props !== undefined) {
        delete node.props[target.name]
        if (Object.keys(node.props).length === 0) delete node.props
      }
      return
    }
    const props = node.props ?? (node.props = {})
    props[target.name] = cloneJson(next.value)
    return
  }
  /** Mutable `aria` record on `node`. */
  const aria = (node.aria as Record<string, unknown> | undefined) ?? undefined
  if (!next.exists) {
    if (aria !== undefined) {
      delete aria[target.name]
      if (Object.keys(aria).length === 0) delete node.aria
    }
    return
  }
  /** Target `aria` dictionary created lazily when absent. */
  const nextAria = aria ?? ((node.aria = {}) as Record<string, unknown>)
  nextAria[target.name] = cloneJson(next.value)
}

/** Parses optional `payload.restoreTarget` used for 1-step atomic undo of `set-i18n-text`. */
function parseRestoreTarget(raw: unknown): II18nPreviousTarget | undefined {
  if (raw === undefined || raw === null) return undefined
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    throw createHostError(
      HostErrorCode.EDIT_INVALID_COMMAND,
      hostErrorText.editInvalidCommand('set-i18n-text', '"restoreTarget" must be an object')
    )
  }
  const rec = raw as Readonly<Record<string, unknown>>
  if (typeof rec.exists !== 'boolean') {
    throw createHostError(
      HostErrorCode.EDIT_INVALID_COMMAND,
      hostErrorText.editInvalidCommand('set-i18n-text', 'restoreTarget.exists must be a boolean')
    )
  }
  return rec.exists ? { exists: true, value: rec.value } : { exists: false }
}

/**
 * Executes the atomic `set-i18n-text` edit command: updates localized values in
 * `messages/<unit>.ts` and (when `target` is supplied and not already bound to the resolved `$t`
 * key) binds the target prop or ARIA attribute on `pages/<page>.json` in one undoable step.
 */
export function executeSetI18nText(
  projectRoot: string,
  payload: Readonly<Record<string, unknown>>
): ISetI18nTextResult {
  /** Validated locale text patch (`{ zh?, en? }`). */
  const values = parseLocaleValues(payload.values)
  /** Optional node prop/aria binding target. */
  const target = parseTargetSpec(payload.target)
  /** Optional explicit undo restore target state. */
  const restoreTarget = parseRestoreTarget(payload.restoreTarget)
  /** Optional explicit `$t` key supplied by caller. */
  const explicitKey =
    typeof payload.key === 'string' && payload.key.trim().length > 0
      ? payload.key.trim()
      : undefined
  /** Optional explicit message unit id supplied by caller. */
  const explicitUnitId =
    typeof payload.unitId === 'string' && payload.unitId.trim().length > 0
      ? payload.unitId.trim()
      : undefined

  /** Target page id when binding or locating a node. */
  const pageId =
    target !== undefined
      ? requireString(payload, 'page', 'set-i18n-text')
      : typeof payload.page === 'string' && payload.page.length > 0
        ? payload.page
        : undefined
  /** True when the target is a page text rather than a node prop or ARIA attribute. */
  const pageTarget = target?.kind === 'page'
  if (pageTarget && pageId?.startsWith(LAYOUT_PAGE_PREFIX) === true) {
    throw createHostError(
      HostErrorCode.EDIT_INVALID_COMMAND,
      hostErrorText.editInvalidCommand('set-i18n-text', `"${pageId}" is a layout, not a page`)
    )
  }
  /** Target node id when binding a prop or ARIA attribute. */
  const nodeId =
    target !== undefined && !pageTarget
      ? requireString(payload, 'nodeId', 'set-i18n-text')
      : typeof payload.nodeId === 'string' && payload.nodeId.length > 0
        ? payload.nodeId
        : undefined

  /** Parsed mutable page document and original text when `pageId` is provided. */
  let pageFile: string | undefined
  let pageBeforeText: string | undefined
  let mutablePage: IMutablePage | undefined
  let targetNode: IMutablePageNode | undefined
  let previousTarget: II18nPreviousTarget | undefined
  /** Layout tree of a `layout:<id>` page, written back through its literal instead of JSON. */
  let layoutTree: ILayoutTreeTarget | undefined

  if (pageId !== undefined && pageId.startsWith(LAYOUT_PAGE_PREFIX)) {
    layoutTree = openLayoutTreePage(projectRoot, pageId)
    pageFile = layoutTree.file
    pageBeforeText = JSON.stringify(layoutTree.source.root())
    mutablePage = cloneJson({
      id: pageId,
      root: layoutTree.source.root()
    }) as unknown as IMutablePage
  } else if (pageId !== undefined) {
    pageFile = join(projectRoot, 'pages', `${pageId}.json`)
    if (!existsSync(pageFile)) {
      throw createHostError(
        HostErrorCode.EDIT_TARGET_NOT_FOUND,
        hostErrorText.editTargetNotFound('page', pageId)
      )
    }
    pageBeforeText = readFileSync(pageFile, 'utf8')
    try {
      mutablePage = cloneJson(JSON.parse(pageBeforeText) as IPage) as unknown as IMutablePage
    } catch (error) {
      throw createHostError(
        HostErrorCode.PARSE_FAILED,
        hostErrorText.parseFailed(pageFile, 'invalid page JSON'),
        error
      )
    }
  }
  if (mutablePage !== undefined) {
    if (pageTarget && target !== undefined) {
      previousTarget = readPageTarget(
        mutablePage as unknown as Record<string, unknown>,
        target.name
      )
    } else if (nodeId !== undefined) {
      const loc = locateNode(mutablePage.root, nodeId)
      if (loc === undefined) {
        throw createHostError(
          HostErrorCode.EDIT_TARGET_NOT_FOUND,
          hostErrorText.editTargetNotFound('node', nodeId)
        )
      }
      targetNode = loc.node
      if (target !== undefined) {
        previousTarget = readNodeTarget(targetNode, target)
      }
    }
  }

  /** Existing `$t` key already bound on `targetNode`, if any. */
  const existingBoundKey =
    previousTarget?.exists === true && isI18nRef(previousTarget.value)
      ? previousTarget.value.$t.trim()
      : undefined

  /** Resolved `$t` key (`<key>` or `<unitId>:<key>`). */
  let resolvedKey = explicitKey ?? existingBoundKey
  /** Target message unit id (`messages/<unitId>.ts`). */
  let unitId: string
  /** Bare key stored inside `messages/<unitId>.ts`. */
  let leafKey: string

  if (resolvedKey !== undefined) {
    const colon = resolvedKey.indexOf(':')
    if (colon > 0 && colon + 1 < resolvedKey.length) {
      unitId = resolvedKey.slice(0, colon)
      leafKey = resolvedKey.slice(colon + 1)
    } else {
      leafKey = resolvedKey
      unitId = resolveMessageUnitId(projectRoot, explicitUnitId, leafKey)
    }
  } else {
    if (target === undefined || pageId === undefined || (nodeId === undefined && !pageTarget)) {
      throw createHostError(
        HostErrorCode.EDIT_INVALID_COMMAND,
        hostErrorText.editInvalidCommand(
          'set-i18n-text',
          'requires either "key" or ("page", "nodeId", "target")'
        )
      )
    }
    unitId = resolveMessageUnitId(projectRoot, explicitUnitId, undefined)
    /** Candidate existing catalog table used to allocate a collision-free key. */
    const candidateFile = join(projectRoot, 'messages', `${unitId}.ts`)
    const existingCatalogs = existsSync(candidateFile)
      ? parseMessageCatalogModule(candidateFile).catalogs
      : {}
    /** Key scope of the page; a layout tree uses `layouts.<id>` (no `:`, which separates units). */
    const keyScope =
      layoutTree === undefined ? pageId : `layouts.${pageId.slice(LAYOUT_PAGE_PREFIX.length)}`
    /** Deterministic base key derived from page, node, and target slot. */
    const baseKey = pageTarget
      ? `${keyScope}.${target.name}`
      : target.kind === 'aria'
        ? `${keyScope}.${nodeId}.aria.${target.name}`
        : target.kind === 'step'
          ? `${keyScope}.${nodeId}.on.${target.event ?? ''}.${target.name}`
          : target.path !== undefined
            ? `${keyScope}.${nodeId}.${target.name}.${target.path.join('.')}`
            : `${keyScope}.${nodeId}.${target.name}`
    leafKey = allocateMessageKey(baseKey, existingCatalogs)
    resolvedKey = unitId === DEFAULT_MESSAGES_UNIT ? leafKey : `${unitId}:${leafKey}`
  }

  /** Absolute path to the target `messages/<unitId>.ts` file. */
  const messageFile = join(projectRoot, 'messages', `${unitId}.ts`)
  /** Parsed existing messages module, or `undefined` when creating a new file. */
  const parsedMsg = existsSync(messageFile) ? parseMessageCatalogModule(messageFile) : undefined
  /** Mutable catalog map updated in place. */
  const nextCatalogs: Record<string, Record<string, string>> = parsedMsg
    ? parsedMsg.catalogs
    : { en: {}, zh: {} }
  /** Captured pre-edit values per touched locale (`null` when previously absent). */
  const previousValues: Record<string, string | null> = {}

  for (const [locale, nextVal] of Object.entries(values)) {
    const existingDict = nextCatalogs[locale]
    previousValues[locale] =
      existingDict !== undefined && Object.hasOwn(existingDict, leafKey)
        ? (existingDict[leafKey] ?? null)
        : null
    if (nextVal === null) {
      if (existingDict !== undefined) delete existingDict[leafKey]
    } else {
      const targetDict = existingDict ?? (nextCatalogs[locale] = {})
      targetDict[leafKey] = nextVal
    }
  }

  /** Next full file contents for `messages/<unitId>.ts`. */
  const nextMessageSource =
    parsedMsg !== undefined
      ? parsedMsg.source.slice(0, parsedMsg.start) +
        formatCatalogObject(nextCatalogs) +
        parsedMsg.source.slice(parsedMsg.end)
      : renderNewMessagesModule(unitId, nextCatalogs)

  /** All file paths actually mutated on disk during this command. */
  const touchedFiles: string[] = []
  if (parsedMsg === undefined || nextMessageSource !== parsedMsg.source) {
    mkdirSync(join(projectRoot, 'messages'), { recursive: true })
    writeFileSync(messageFile, nextMessageSource, 'utf8')
    touchedFiles.push(messageFile)
  }

  /** Whether `pages/<page>.json` was rewritten during this command. */
  let pageChanged = false
  if (
    pageFile !== undefined &&
    mutablePage !== undefined &&
    (targetNode !== undefined || pageTarget) &&
    target !== undefined
  ) {
    /** Binding to write: the undo restore value, or the resolved key when not bound yet. */
    const next: II18nPreviousTarget | undefined =
      restoreTarget ??
      (existingBoundKey !== resolvedKey ? { exists: true, value: { $t: resolvedKey } } : undefined)
    if (next !== undefined && pageTarget) {
      writePageTarget(mutablePage as unknown as Record<string, unknown>, target.name, next)
    } else if (next !== undefined && targetNode !== undefined) {
      writeNodeTarget(targetNode, target, next)
    }
    if (layoutTree !== undefined) {
      if (JSON.stringify(mutablePage.root) !== pageBeforeText) {
        layoutTree.source.write(mutablePage.root as unknown as IPage['root'])
        touchedFiles.push(pageFile)
        pageChanged = true
      }
    } else {
      /** Serialized page JSON after binding update. */
      const persistedPage: Record<string, unknown> = { ...mutablePage }
      delete persistedPage.path
      const nextPageText = `${JSON.stringify(persistedPage, null, 2)}\n`
      if (nextPageText !== pageBeforeText) {
        writeFileSync(pageFile, nextPageText, 'utf8')
        touchedFiles.push(pageFile)
        pageChanged = true
      }
    }
  }

  if (touchedFiles.length === 0) touchedFiles.push(messageFile)

  return {
    ok: true,
    command: 'set-i18n-text',
    file: pageChanged && pageFile !== undefined ? pageFile : messageFile,
    files: touchedFiles,
    ...(pageId === undefined ? {} : { page: pageId }),
    ...(nodeId === undefined ? {} : { affectedIds: [nodeId] }),
    messageKey: resolvedKey,
    messageUnitId: unitId,
    messageFile,
    previousValues,
    ...(previousTarget === undefined ? {} : { previousTarget })
  }
}

/** One message a generator adds: the key it would like and its text per locale. */
export type IGeneratedMessage = {
  /** Wanted key; a taken key gets a numeric suffix. */
  readonly baseKey: string
  /** Text per locale; a locale without its own text takes the `en` text. */
  readonly text: Readonly<Record<string, string>> & { readonly en: string }
}

/** Keys and file written by `addGeneratedMessages`. */
export type IGeneratedMessagesResult = {
  /** `$t` key of each message, in input order (`<unit>:<key>` outside the default unit). */
  readonly keys: readonly string[]
  /** Messages unit file written. */
  readonly file: string
}

/**
 * Adds `messages` as new keys of the default messages unit, in every locale the unit has, with one
 * file write. Used by generators (table columns, forms) that create texts for the user to edit.
 * Throws the catalog parse errors of `set-i18n-text` before writing anything.
 */
export function addGeneratedMessages(
  projectRoot: string,
  messages: readonly IGeneratedMessage[]
): IGeneratedMessagesResult {
  /** Unit receiving the messages. */
  const unitId = resolveMessageUnitId(projectRoot, undefined, undefined)
  /** Unit file path. */
  const file = join(projectRoot, 'messages', `${unitId}.ts`)
  /** Parsed unit, or undefined when it does not exist yet. */
  const parsed = existsSync(file) ? parseMessageCatalogModule(file) : undefined
  /** Mutable catalogs updated in place. */
  const catalogs: Record<string, Record<string, string>> = parsed?.catalogs ?? { en: {}, zh: {} }
  /** Locales every message is written in. */
  const locales = Object.keys(catalogs)
  /** Resolved `$t` keys. */
  const keys: string[] = []
  for (const message of messages) {
    /** Free key for this message. */
    const leaf = allocateMessageKey(message.baseKey, catalogs)
    for (const locale of locales)
      (catalogs[locale] as Record<string, string>)[leaf] = message.text[locale] ?? message.text.en
    keys.push(unitId === DEFAULT_MESSAGES_UNIT ? leaf : `${unitId}:${leaf}`)
  }
  mkdirSync(join(projectRoot, 'messages'), { recursive: true })
  writeFileSync(
    file,
    parsed === undefined
      ? renderNewMessagesModule(unitId, catalogs)
      : parsed.source.slice(0, parsed.start) +
          formatCatalogObject(catalogs) +
          parsed.source.slice(parsed.end),
    'utf8'
  )
  return { keys, file }
}
