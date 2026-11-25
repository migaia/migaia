/**
 * Runtime-neutral message contract: message name grammar, linear pattern parser for string,
 * `$plural` and `$select` messages, static catalog drift checking, and descriptor metadata
 * localization helpers. Uses only standard ECMAScript built-ins.
 */
import { PartContractErrorCode } from './error-code.ts'
import {
  MessageMetaInvalidReason,
  MessagesDescriptorInvalidReason,
  PartContractErrorText
} from './error-text.ts'
import { createPartContractError } from './errors.ts'
import { isRecord } from './record.ts'
import type { IDescriptor, IIssue } from './types.ts'

/** Fixed upper bounds of message identifiers. */
export const MessageLimit = { name: 200, namespace: 40 } as const

/** Prefix of `kind: 'messages'` catalog descriptor ids. */
export const MESSAGES_ID_PREFIX = 'messages.'

/** Suffix of `kind: 'messages'` catalog descriptor ids. */
export const MESSAGES_ID_SUFFIX = '@1'

/**
 * Extracts the namespace from a `messages.<namespace>@1` descriptor id, or returns `undefined` when
 * the id does not carry both the canonical prefix and suffix.
 */
export function messagesIdNamespace(id: string): string | undefined {
  if (!id.startsWith(MESSAGES_ID_PREFIX) || !id.endsWith(MESSAGES_ID_SUFFIX)) return undefined
  return id.slice(MESSAGES_ID_PREFIX.length, id.length - MESSAGES_ID_SUFFIX.length)
}

/** Descriptor `meta` key carrying localized message names for descriptor text fields. */
export const MESSAGE_META_KEY = 'part.i18n'

/** Rule codes produced by static message catalog checks and the blueprint `$t` rule. */
export const MessageRule = {
  missing: 'message.missing',
  extra: 'message.extra',
  args: 'message.args',
  syntax: 'message.syntax',
  errorTarget: 'message.error-target',
  unknown: 'message.unknown'
} as const

/** One message rule code value. */
export type IMessageRule = (typeof MessageRule)[keyof typeof MessageRule]

/** A string message pattern with `{arg}` placeholders and `{{`/`}}` escapes. */
export type IMessagePattern = string

/** A pluralized message keyed by `=<integer>` and CLDR plural categories with mandatory `other`. */
export type IPluralMessage = {
  readonly $plural: string
  readonly other: IMessagePattern
} & Readonly<Record<string, IMessagePattern>>

/** A select message keyed by string cases with mandatory `other`. */
export type ISelectMessage = {
  readonly $select: string
  readonly other: IMessagePattern
} & Readonly<Record<string, IMessagePattern>>

/** One message entry in a catalog. */
export type IMessageValue = IMessagePattern | IPluralMessage | ISelectMessage

/** Flat catalog mapping message keys to message values. */
export type IMessageCatalog = Readonly<Record<string, IMessageValue>>

/** One compiled token inside a message pattern. */
export type IMessagePart =
  | { readonly kind: 'text'; readonly text: string }
  | {
      readonly kind: 'arg'
      readonly name: string
      readonly format?: 'number' | 'date' | 'time'
      readonly style?: string
    }
  | { readonly kind: 'count' }

/** Compiled representation of one message value, cached per catalog entry. */
export type ICompiledMessage =
  | {
      readonly kind: 'pattern'
      readonly parts: readonly IMessagePart[]
      readonly args: readonly string[]
    }
  | {
      readonly kind: 'plural' | 'select'
      readonly arg: string
      readonly cases: Readonly<Record<string, readonly IMessagePart[]>>
      readonly args: readonly string[]
    }

/** Result of parsing one message value. */
export type IMessageParse =
  | { readonly ok: true; readonly message: ICompiledMessage }
  | { readonly ok: false; readonly reason: string; readonly offset: number }

/** Localized message names attached to `descriptor.meta['part.i18n']`. */
export type IMessageMeta = {
  readonly title?: string
  readonly description?: string
  readonly examples?: readonly { readonly title?: string; readonly description?: string }[]
  readonly regions?: Readonly<Record<string, string>>
  readonly args?: Readonly<
    Record<string, { readonly title?: string; readonly description?: string }>
  >
}

/** Field selector accepted by `descriptorText`. */
export type IDescriptorTextField =
  | 'title'
  | 'description'
  | { readonly example: number; readonly text: 'title' | 'description' }
  | { readonly region: string }
  | { readonly arg: string; readonly text: 'title' | 'description' }

/** One namespace entry handed to `checkMessages`. */
export type IMessageNamespaceCheck = {
  readonly namespace: string
  readonly defaultLocale: string
  readonly catalogs: Readonly<Record<string, IMessageCatalog>>
  readonly errors?: Readonly<Record<string, Readonly<Record<string, string>>>>
}

/** Input of `checkMessages`. */
export type IMessageCheckInput = {
  readonly namespaces: readonly IMessageNamespaceCheck[]
}

/** Allowed namespace grammar: lowercase letter followed by up to 39 letters, digits or hyphens. */
const NAMESPACE_PATTERN = /^[a-z][a-z0-9-]{0,39}$/

/** Allowed message key grammar: dot-separated identifier segments. */
const KEY_PATTERN = /^[A-Za-z0-9_-]+(\.[A-Za-z0-9_-]+)*$/

/** Allowed placeholder argument name grammar. */
const ARG_NAME_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/

/** Exact integer selector grammar for plural branches. */
const PLURAL_EXACT_PATTERN = /^=\d+$/

/** Six fixed CLDR plural category names. */
const PLURAL_CATEGORIES: ReadonlySet<string> = new Set([
  'zero',
  'one',
  'two',
  'few',
  'many',
  'other'
])

/** Allowed number format styles; fixed two entries. */
const NUMBER_STYLES: ReadonlySet<string> = new Set(['integer', 'percent'])

/** Allowed date and time format styles; fixed four entries. */
const DATE_TIME_STYLES: ReadonlySet<string> = new Set(['short', 'medium', 'long', 'full'])

/** Allowed top-level keys of `meta['part.i18n']`; fixed five entries. */
const META_KEYS: ReadonlySet<string> = new Set([
  'title',
  'description',
  'examples',
  'regions',
  'args'
])

/** Allowed text keys on example and arg entries in `meta['part.i18n']`; fixed two entries. */
const TEXT_PAIR_KEYS: ReadonlySet<string> = new Set(['title', 'description'])

/** Counts Unicode code points in a string. */
function countCodePoints(text: string): number {
  /** Accumulated code point count. */
  let count = 0
  for (const _ of text) count += 1
  return count
}

/** True when `value` is a valid message namespace name. */
export function isMessageNamespace(value: unknown): value is string {
  return typeof value === 'string' && NAMESPACE_PATTERN.test(value)
}

/** True when `value` is a valid message key inside a namespace. */
export function isMessageKey(value: unknown): value is string {
  return typeof value === 'string' && KEY_PATTERN.test(value)
}

/** True when `value` is a valid full message name `<namespace>:<key>` within the length limit. */
export function isMessageName(value: unknown): value is string {
  if (typeof value !== 'string') return false
  if (countCodePoints(value) > MessageLimit.name) return false
  /** Separator position between namespace and key. */
  const colon = value.indexOf(':')
  if (colon <= 0) return false
  return NAMESPACE_PATTERN.test(value.slice(0, colon)) && KEY_PATTERN.test(value.slice(colon + 1))
}

/** Splits a full message name `<namespace>:<key>` into its namespace and key parts. */
export function splitMessageName(name: string): {
  readonly namespace: string
  readonly key: string
} {
  /** Separator position between namespace and key. */
  const colon = name.indexOf(':')
  return colon < 0
    ? { namespace: '', key: name }
    : { namespace: name.slice(0, colon), key: name.slice(colon + 1) }
}

/** Parsed result of a single string pattern. */
type IPatternParse =
  | { readonly ok: true; readonly parts: readonly IMessagePart[]; readonly args: readonly string[] }
  | { readonly ok: false; readonly reason: string; readonly offset: number }

/** Parses the interior of one `{...}` placeholder starting at `offset` in the source pattern. */
function parsePlaceholder(
  raw: string,
  offset: number
):
  | { readonly ok: true; readonly part: Extract<IMessagePart, { readonly kind: 'arg' }> }
  | { readonly ok: false; readonly reason: string; readonly offset: number } {
  /** Comma-separated segments of the placeholder. */
  const segments = raw.split(',').map((segment) => segment.trim())
  if (segments.length < 1 || segments.length > 3)
    return { ok: false, reason: 'invalid placeholder syntax', offset }
  /** Argument name segment. */
  const name = segments[0] as string
  if (!ARG_NAME_PATTERN.test(name))
    return { ok: false, reason: 'invalid placeholder argument name', offset }
  if (segments.length === 1) return { ok: true, part: { kind: 'arg', name } }
  /** Format kind segment. */
  const format = segments[1] as string
  if (format !== 'number' && format !== 'date' && format !== 'time')
    return { ok: false, reason: `unsupported placeholder format "${format}"`, offset }
  if (segments.length === 2) return { ok: true, part: { kind: 'arg', name, format } }
  /** Style segment. */
  const style = segments[2] as string
  /** Allowed style set for the format. */
  const allowed = format === 'number' ? NUMBER_STYLES : DATE_TIME_STYLES
  if (!allowed.has(style))
    return { ok: false, reason: `unsupported ${format} style "${style}"`, offset }
  return { ok: true, part: { kind: 'arg', name, format, style } }
}

/** Flushes buffered literal text chunks into a single `text` part. */
function flushText(parts: IMessagePart[], chunks: string[]): void {
  if (chunks.length === 0) return
  parts.push({ kind: 'text', text: chunks.length === 1 ? (chunks[0] as string) : chunks.join('') })
  chunks.length = 0
}

/**
 * Parses one string pattern in a single left-to-right pass (O(n) in pattern length). When
 * `allowCount` is true (inside `$plural` branches), `#` emits a `count` part.
 */
function parsePattern(pattern: string, allowCount: boolean): IPatternParse {
  /** Emitted pattern parts. */
  const parts: IMessagePart[] = []
  /** Buffered adjacent literal chunks flushed in one O(n) join before any non-text part. */
  const textChunks: string[] = []
  /** Collected unique argument names in order of first appearance. */
  const args: string[] = []
  /** Deduplication set for argument names. */
  const seen = new Set<string>()
  /** Start index of the current literal text slice. */
  let textStart = 0
  /** Current scan cursor. */
  let index = 0
  while (index < pattern.length) {
    /** Current code unit. */
    const ch = pattern[index] as string
    if (ch === '{') {
      if (pattern[index + 1] === '{') {
        if (index > textStart) textChunks.push(pattern.slice(textStart, index))
        textChunks.push('{')
        index += 2
        textStart = index
        continue
      }
      if (index > textStart) textChunks.push(pattern.slice(textStart, index))
      flushText(parts, textChunks)
      /** Closing brace search index. */
      const close = pattern.indexOf('}', index + 1)
      if (close < 0) return { ok: false, reason: 'unclosed placeholder', offset: index }
      /** Nested open brace check inside placeholder. */
      const nested = pattern.indexOf('{', index + 1)
      if (nested >= 0 && nested < close)
        return { ok: false, reason: 'nested brace in placeholder', offset: nested }
      /** Parsed placeholder part. */
      const parsed = parsePlaceholder(pattern.slice(index + 1, close), index)
      if (!parsed.ok) return parsed
      parts.push(parsed.part)
      if (!seen.has(parsed.part.name)) {
        seen.add(parsed.part.name)
        args.push(parsed.part.name)
      }
      index = close + 1
      textStart = index
      continue
    }
    if (ch === '}') {
      if (pattern[index + 1] === '}') {
        if (index > textStart) textChunks.push(pattern.slice(textStart, index))
        textChunks.push('}')
        index += 2
        textStart = index
        continue
      }
      return { ok: false, reason: 'unexpected closing brace', offset: index }
    }
    if (allowCount && ch === '#') {
      if (index > textStart) textChunks.push(pattern.slice(textStart, index))
      flushText(parts, textChunks)
      parts.push({ kind: 'count' })
      index += 1
      textStart = index
      continue
    }
    index += 1
  }
  if (textStart < pattern.length) textChunks.push(pattern.slice(textStart))
  flushText(parts, textChunks)
  return { ok: true, parts, args }
}

/** True when a plural branch key is `=<integer>` or one of the six CLDR categories. */
function isPluralBranchKey(key: string): boolean {
  return PLURAL_CATEGORIES.has(key) || PLURAL_EXACT_PATTERN.test(key)
}

/** Parses a `$plural` or `$select` object message. */
function parseBranchMessage(
  value: Record<string, unknown>,
  kind: 'plural' | 'select'
): IMessageParse {
  /** Discriminator key name (`$plural` or `$select`). */
  const discriminator = kind === 'plural' ? '$plural' : '$select'
  /** Opposite discriminator key, forbidden on the same object. */
  const opposite = kind === 'plural' ? '$select' : '$plural'
  if (Object.hasOwn(value, opposite))
    return { ok: false, reason: 'message cannot have both $plural and $select', offset: 0 }
  /** Selector argument name. */
  const arg = value[discriminator]
  if (typeof arg !== 'string' || !ARG_NAME_PATTERN.test(arg))
    return { ok: false, reason: `invalid ${discriminator} argument name`, offset: 0 }
  if (!Object.hasOwn(value, 'other') || typeof value.other !== 'string')
    return {
      ok: false,
      reason: `${discriminator} message requires a string "other" case`,
      offset: 0
    }
  /**
   * Compiled cases keyed by branch name with a null prototype so keys like `__proto__` stay own
   * properties.
   */
  const cases: Record<string, readonly IMessagePart[]> = Object.create(null) as Record<
    string,
    readonly IMessagePart[]
  >
  /** Collected unique argument names starting with the selector argument. */
  const args: string[] = [arg]
  /** Deduplication set for argument names. */
  const seen = new Set<string>([arg])
  for (const [key, branch] of Object.entries(value)) {
    if (key === discriminator) continue
    if (kind === 'plural' && !isPluralBranchKey(key))
      return { ok: false, reason: `invalid plural case "${key}"`, offset: 0 }
    if (typeof branch !== 'string')
      return { ok: false, reason: `branch "${key}" must be a string pattern`, offset: 0 }
    /** Parsed branch pattern. */
    const parsed = parsePattern(branch, kind === 'plural')
    if (!parsed.ok) return parsed
    cases[key] = parsed.parts
    for (const name of parsed.args) {
      if (!seen.has(name)) {
        seen.add(name)
        args.push(name)
      }
    }
  }
  return { ok: true, message: { kind, arg, cases, args } }
}

/** Parses one message value (string pattern, `$plural` object, or `$select` object). */
export function parseMessage(value: unknown): IMessageParse {
  if (typeof value === 'string') {
    /** Parsed string pattern. */
    const parsed = parsePattern(value, false)
    if (!parsed.ok) return parsed
    return { ok: true, message: { kind: 'pattern', parts: parsed.parts, args: parsed.args } }
  }
  if (!isRecord(value))
    return { ok: false, reason: 'message must be a string, $plural, or $select object', offset: 0 }
  if (Object.hasOwn(value, '$plural')) return parseBranchMessage(value, 'plural')
  if (Object.hasOwn(value, '$select')) return parseBranchMessage(value, 'select')
  return { ok: false, reason: 'message must be a string, $plural, or $select object', offset: 0 }
}

/** True when two argument sets contain the exact same names; O(n) with no sorting. */
function sameArgSet(a: ReadonlySet<string>, b: readonly string[]): boolean {
  if (a.size !== b.length) return false
  for (const name of b) if (!a.has(name)) return false
  return true
}

/** Creates one `IIssue` for `checkMessages`. */
function messageIssue(
  address: string,
  path: string,
  rule: IMessageRule,
  severity: 'error' | 'warning'
): IIssue {
  return { address, facet: 'messages', path, code: rule, rule, messageKey: rule, severity }
}

/**
 * Checks message catalogs across namespaces for drift, syntax errors, argument mismatches and
 * broken error-map targets. Single linear pass over all entries.
 */
export function checkMessages(input: IMessageCheckInput): IIssue[] {
  /** Collected issues in deterministic traversal order. */
  const issues: IIssue[] = []
  for (const entry of input.namespaces) {
    /** Catalog descriptor address for this namespace. */
    const address = `${MESSAGES_ID_PREFIX}${entry.namespace}${MESSAGES_ID_SUFFIX}`
    /** Default locale catalog used as the baseline key set. */
    const defaultCatalog = entry.catalogs[entry.defaultLocale] ?? {}
    /** Parsed argument sets of each valid key in the default locale. */
    const defaultArgs = new Map<string, ReadonlySet<string>>()
    for (const [key, value] of Object.entries(defaultCatalog)) {
      /** Parse result for the default locale entry. */
      const parsed = parseMessage(value)
      if (!parsed.ok)
        issues.push(
          messageIssue(address, `${entry.defaultLocale}/${key}`, MessageRule.syntax, 'error')
        )
      else defaultArgs.set(key, new Set(parsed.message.args))
    }
    for (const [locale, catalog] of Object.entries(entry.catalogs)) {
      if (locale === entry.defaultLocale) continue
      for (const key of Object.keys(defaultCatalog)) {
        if (!Object.hasOwn(catalog, key))
          issues.push(messageIssue(address, `${locale}/${key}`, MessageRule.missing, 'error'))
      }
      for (const [key, value] of Object.entries(catalog)) {
        /** Issue path for this locale and key. */
        const path = `${locale}/${key}`
        /** Parse result for this entry. */
        const parsed = parseMessage(value)
        if (!Object.hasOwn(defaultCatalog, key)) {
          issues.push(messageIssue(address, path, MessageRule.extra, 'warning'))
          if (!parsed.ok) issues.push(messageIssue(address, path, MessageRule.syntax, 'error'))
          continue
        }
        if (!parsed.ok) {
          issues.push(messageIssue(address, path, MessageRule.syntax, 'error'))
          continue
        }
        /** Baseline argument set from the default locale. */
        const expected = defaultArgs.get(key)
        if (expected !== undefined && !sameArgSet(expected, parsed.message.args))
          issues.push(messageIssue(address, path, MessageRule.args, 'error'))
      }
    }
    for (const codes of Object.values(entry.errors ?? {})) {
      for (const targetKey of Object.values(codes)) {
        if (!Object.hasOwn(defaultCatalog, targetKey))
          issues.push(messageIssue(address, targetKey, MessageRule.errorTarget, 'error'))
      }
    }
  }
  return issues
}

/** Reads the `meta['part.i18n']` object from a descriptor when present. */
function messageMetaOf(descriptor: IDescriptor): IMessageMeta | undefined {
  /** Raw metadata value. */
  const raw = descriptor.meta?.[MESSAGE_META_KEY]
  return isRecord(raw) ? (raw as unknown as IMessageMeta) : undefined
}

/** Resolves a nested property schema inside `descriptor.args` along a dot-separated path. */
function argPropertySchema(
  descriptor: IDescriptor,
  path: string
): Readonly<Record<string, unknown>> | undefined {
  /** Current schema node while descending properties. */
  let current: unknown = descriptor.args
  for (const segment of path.split('.')) {
    if (
      !isRecord(current) ||
      !isRecord(current.properties) ||
      !Object.hasOwn(current.properties, segment)
    )
      return undefined
    current = current.properties[segment]
  }
  return isRecord(current) ? current : undefined
}

/** Returns the localized message name from `meta['part.i18n']` for `field`, if declared. */
function metaMessageName(
  meta: IMessageMeta | undefined,
  field: IDescriptorTextField
): string | undefined {
  if (meta === undefined) return undefined
  if (field === 'title' || field === 'description') return meta[field]
  if ('example' in field) return meta.examples?.[field.example]?.[field.text]
  if ('region' in field) {
    return meta.regions !== undefined && Object.hasOwn(meta.regions, field.region)
      ? meta.regions[field.region]
      : undefined
  }
  /** Localized text pair for the requested arg path, when declared as an own property. */
  const argMeta =
    meta.args !== undefined && Object.hasOwn(meta.args, field.arg)
      ? meta.args[field.arg]
      : undefined
  return argMeta !== undefined && Object.hasOwn(argMeta, field.text)
    ? argMeta[field.text]
    : undefined
}

/** Returns the literal fallback text on `descriptor` for `field`. */
function literalDescriptorText(
  descriptor: IDescriptor,
  field: IDescriptorTextField
): string | undefined {
  if (field === 'title' || field === 'description') return descriptor[field]
  if ('example' in field) return descriptor.editor?.examples?.[field.example]?.[field.text]
  if ('region' in field) {
    /** Layout regions declared on the descriptor. */
    const regions = descriptor.behavior?.layout?.regions ?? []
    for (const region of regions) if (region.name === field.region) return region.label
    return undefined
  }
  /** Property schema for the requested arg path. */
  const prop = argPropertySchema(descriptor, field.arg)
  /** Literal title or description on the schema. */
  const text = prop?.[field.text]
  return typeof text === 'string' ? text : undefined
}

/**
 * Returns the localized text of a descriptor field when `translate` is given and
 * `meta['part.i18n']` declares a message name for it; otherwise returns the descriptor's literal
 * fallback text.
 */
export function descriptorText(
  descriptor: IDescriptor,
  field: IDescriptorTextField,
  translate?: (name: string) => string
): string | undefined {
  /** Message name declared in `meta['part.i18n']`. */
  const key = metaMessageName(messageMetaOf(descriptor), field)
  if (translate !== undefined && key !== undefined) return translate(key)
  return literalDescriptorText(descriptor, field)
}

/** Throws `DESCRIPTOR_INVALID` with a clear reason. */
function invalidMeta(id: string, reason: string): never {
  throw createPartContractError(
    PartContractErrorCode.descriptorInvalid,
    PartContractErrorText.messageMetaInvalid(id, MESSAGE_META_KEY, reason)
  )
}

/** Checks an object containing optional `title` and `description` message names. */
function checkTextPair(id: string, value: unknown, label: string): void {
  if (!isRecord(value)) invalidMeta(id, MessageMetaInvalidReason.fieldNotObject(label))
  for (const [key, entry] of Object.entries(value)) {
    if (!TEXT_PAIR_KEYS.has(key))
      invalidMeta(id, MessageMetaInvalidReason.fieldKeyNotAllowed(label, key))
    if (entry !== undefined && !isMessageName(entry))
      invalidMeta(id, MessageMetaInvalidReason.invalidMessageName(`${label}.${key}`))
  }
}

/** Validates the shape and message names of `descriptor.meta['part.i18n']`. */
export function checkMessageMeta(id: string, meta: unknown): void {
  if (!isRecord(meta)) invalidMeta(id, MessageMetaInvalidReason.notObject)
  for (const [key, value] of Object.entries(meta)) {
    if (!META_KEYS.has(key)) invalidMeta(id, MessageMetaInvalidReason.unknownKey(key))
    if (value === undefined) continue
    if (key === 'title' || key === 'description') {
      if (!isMessageName(value)) invalidMeta(id, MessageMetaInvalidReason.invalidMessageName(key))
    } else if (key === 'examples') {
      if (!Array.isArray(value)) invalidMeta(id, MessageMetaInvalidReason.examplesNotArray)
      for (let i = 0; i < value.length; i += 1) checkTextPair(id, value[i], `examples.${i}`)
    } else if (key === 'regions') {
      if (!isRecord(value)) invalidMeta(id, MessageMetaInvalidReason.fieldNotObject('regions'))
      for (const [region, name] of Object.entries(value))
        if (!isMessageName(name))
          invalidMeta(id, MessageMetaInvalidReason.invalidMessageName(`regions.${region}`))
    } else if (key === 'args') {
      if (!isRecord(value)) invalidMeta(id, MessageMetaInvalidReason.fieldNotObject('args'))
      for (const [argPath, pair] of Object.entries(value))
        checkTextPair(id, pair, `args.${argPath}`)
    }
  }
}

/** Throws `DESCRIPTOR_INVALID` for a malformed `kind: 'messages'` catalog descriptor. */
function invalidMessagesDescriptor(id: string, reason: string): never {
  throw createPartContractError(
    PartContractErrorCode.descriptorInvalid,
    PartContractErrorText.messagesDescriptorInvalid(id, reason)
  )
}

/** Validates the fields of a `kind: 'messages'` catalog descriptor. */
export function checkMessagesDescriptor(descriptor: Record<string, unknown>): void {
  /** Descriptor id for diagnostics. */
  const id = String(descriptor.id)
  /** Namespace slice extracted from `messages.<namespace>@1`. */
  const namespace = messagesIdNamespace(id) ?? ''
  if (!isMessageNamespace(namespace))
    invalidMessagesDescriptor(id, MessagesDescriptorInvalidReason.idFormat)
  /** Default locale tag. */
  const defaultLocale = descriptor.default
  /** Declared locale tags. */
  const locales = descriptor.locales
  /** Default locale message keys. */
  const keys = descriptor.keys
  if (typeof defaultLocale !== 'string' || defaultLocale === '')
    invalidMessagesDescriptor(id, MessagesDescriptorInvalidReason.defaultLocale)
  if (
    !Array.isArray(locales) ||
    locales.length === 0 ||
    !locales.every((tag) => typeof tag === 'string' && tag !== '') ||
    !locales.includes(defaultLocale)
  )
    invalidMessagesDescriptor(id, MessagesDescriptorInvalidReason.locales)
  if (!Array.isArray(keys) || !keys.every((key) => isMessageKey(key)))
    invalidMessagesDescriptor(id, MessagesDescriptorInvalidReason.keys)
}
