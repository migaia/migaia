import { createAddressIndex, type IBlueprint } from '@migaia/part-contract'

/** Kinds of printed tokens; each has its own highlight class. */
export const Json5Token = {
  key: 'key',
  string: 'string',
  number: 'number',
  boolean: 'boolean',
  null: 'null',
  punct: 'punct',
  comment: 'comment',
  binding: 'binding',
  space: 'space'
} as const

/** One token kind. */
export type Json5Token = keyof typeof Json5Token

/** One printed token; `address` marks the first token of a blueprint node. */
export type IJson5Token = {
  readonly kind: Json5Token
  readonly text: string
  readonly address?: string
}

/** Comment sources: part titles, binding notes and event handler origins. */
export type IJson5Annotations = {
  /** Title of a part tag (`button@1` → `Button`). */
  title?(tag: string): string | undefined
  /** Origin of an effect id (kind and plugin). */
  handler?(id: string): string | undefined
}

/** Identifier keys print without quotes. */
const IDENTIFIER = /^[A-Za-z_$][A-Za-z0-9_$]*$/

/** Binding markers and what they mean. Fixed three-entry table. */
const BINDINGS = { $state: 'state path', $derive: 'derive', $resource: 'resource' } as const

/**
 * Printer state: tokens, annotations and the address of every node of the printed blueprint, keyed
 * by node object. Addresses come from the contract's address index, so they match the
 * `data-part-address` of rendered elements (slot segments, generated names, ordinals).
 */
type IPrinter = {
  readonly tokens: IJson5Token[]
  readonly annotations: IJson5Annotations
  readonly addresses: Map<object, INodeAddresses>
}

/** Addresses of one node object in index order, and the next one to hand out. */
type INodeAddresses = { readonly list: string[]; next: number }

/** Adds a token. */
function push(printer: IPrinter, kind: Json5Token, text: string, address?: string): void {
  printer.tokens.push(address === undefined ? { kind, text } : { kind, text, address })
}

/** Single-quoted JSON5 string. */
function quote(value: string): string {
  return `'${value.replaceAll('\\', '\\\\').replaceAll("'", "\\'").replaceAll('\n', '\\n').replaceAll('\r', '\\r')}'`
}

/** Binding marker of an object, if it is a binding. */
function bindingOf(value: Record<string, unknown>): keyof typeof BINDINGS | undefined {
  for (const marker of Object.keys(BINDINGS) as (keyof typeof BINDINGS)[])
    if (marker in value) return marker
  return undefined
}

/** Whether a printed value is a blueprint document (an object whose `root` is a node). */
function isBlueprint(value: unknown): value is IBlueprint {
  if (typeof value !== 'object' || value === null) return false
  /** Root candidate. */
  const root = (value as { root?: unknown }).root
  return (
    typeof root === 'object' && root !== null && typeof (root as { tag?: unknown }).tag === 'string'
  )
}

/**
 * Addresses of each node object of a blueprint, in index order, from one index walk; empty for any
 * other value. A node object used twice (code-built blueprints may reuse one) has two addresses,
 * taken one per printed occurrence.
 */
function addressesOf(value: unknown): Map<object, INodeAddresses> {
  /** Addresses by node object. */
  const addresses = new Map<object, INodeAddresses>()
  if (!isBlueprint(value)) return addresses
  for (const entry of createAddressIndex(value).entries()) {
    /** Addresses already found for this object. */
    const found = addresses.get(entry.node)
    if (found === undefined) addresses.set(entry.node, { list: [entry.address], next: 0 })
    else found.list.push(entry.address)
  }
  return addresses
}

/** Next unused address of a node object, or undefined when it has none left. O(1). */
function takeAddress(printer: IPrinter, node: object): string | undefined {
  /** Addresses of the object. */
  const found = printer.addresses.get(node)
  if (found === undefined || found.next >= found.list.length) return undefined
  found.next += 1
  return found.list[found.next - 1]
}

/** Prints a value at an indent. */
function printValue(printer: IPrinter, value: unknown, indent: string): void {
  if (value === null) push(printer, Json5Token.null, 'null')
  else if (typeof value === 'string') push(printer, Json5Token.string, quote(value))
  else if (typeof value === 'number')
    push(printer, Json5Token.number, Number.isFinite(value) ? String(value) : 'null')
  else if (typeof value === 'boolean') push(printer, Json5Token.boolean, String(value))
  else if (Array.isArray(value)) printArray(printer, value, indent)
  else if (typeof value === 'object') printObject(printer, value as Record<string, unknown>, indent)
  else push(printer, Json5Token.null, 'null')
}

/** Prints an array, one item per line with trailing commas. */
function printArray(printer: IPrinter, items: readonly unknown[], indent: string): void {
  if (items.length === 0) {
    push(printer, Json5Token.punct, '[]')
    return
  }
  push(printer, Json5Token.punct, '[')
  /** Indent of the items. */
  const inner = `${indent}  `
  for (const item of items) {
    push(printer, Json5Token.space, `\n${inner}`)
    printValue(printer, item, inner)
    push(printer, Json5Token.punct, ',')
  }
  push(printer, Json5Token.space, `\n${indent}`)
  push(printer, Json5Token.punct, ']')
}

/** Line terminators, which would end a `//` comment early. */
const LINE_BREAKS = /[\r\n\u2028\u2029]+/g

/** Text safe inside a `//` comment: line terminators become spaces. */
function commentText(text: string): string {
  return text.replace(LINE_BREAKS, ' ')
}

/** Comment of a key's value: binding meaning or handler origin. */
function trailingNote(
  printer: IPrinter,
  key: string,
  value: unknown,
  parentKey: string | undefined
): string | undefined {
  if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
    /** Binding marker. */
    const marker = bindingOf(value as Record<string, unknown>)
    if (marker !== undefined)
      return `${BINDINGS[marker]} ${String((value as Record<string, unknown>)[marker])}`
  }
  if (key === 'handler' && typeof value === 'string' && parentKey !== undefined)
    return printer.annotations.handler?.(value)
  return undefined
}

/**
 * Prints an object. A blueprint node (an object with `tag`) gets a title comment line and its
 * address on the first token; bindings and event handlers get trailing comments.
 */
function printObject(printer: IPrinter, value: Record<string, unknown>, indent: string): void {
  /** Keys in order; `undefined` entries are left out, as JSON does. */
  const keys = Object.keys(value).filter((key) => value[key] !== undefined)
  if (keys.length === 0) {
    push(printer, Json5Token.punct, '{}')
    return
  }
  /** Node address, when the object is a node. */
  const address = typeof value.tag === 'string' ? takeAddress(printer, value) : undefined
  /** Title of a node. */
  const title = typeof value.tag === 'string' ? printer.annotations.title?.(value.tag) : undefined
  if (title !== undefined) {
    push(
      printer,
      Json5Token.comment,
      `// ${commentText(`${String(value.tag)}: ${title}`)}`,
      address
    )
    push(printer, Json5Token.space, `\n${indent}`)
    push(printer, Json5Token.punct, '{')
  } else push(printer, Json5Token.punct, '{', address)
  /** Indent of the entries. */
  const inner = `${indent}  `
  /** Whether the object is an event subscription (it has a `handler`). */
  const subscription = Object.hasOwn(value, 'handler')
  for (const key of keys) {
    push(printer, Json5Token.space, `\n${inner}`)
    push(printer, Json5Token.key, IDENTIFIER.test(key) ? key : quote(key))
    push(printer, Json5Token.punct, ': ')
    /** Entry value. */
    const entry = value[key]
    /** Binding marker of the value. */
    const isBinding =
      typeof entry === 'object' &&
      entry !== null &&
      !Array.isArray(entry) &&
      bindingOf(entry as Record<string, unknown>) !== undefined
    if (isBinding) printBinding(printer, entry as Record<string, unknown>)
    else printValue(printer, entry, inner)
    push(printer, Json5Token.punct, ',')
    /** Trailing note of the entry. */
    const note = trailingNote(printer, key, entry, subscription ? key : undefined)
    if (note !== undefined) push(printer, Json5Token.comment, ` // ${commentText(note)}`)
  }
  push(printer, Json5Token.space, `\n${indent}`)
  push(printer, Json5Token.punct, '}')
}

/** One-line JSON5 form of a binding entry value. */
function inlineValue(item: unknown): string {
  return typeof item === 'string' ? quote(item) : (JSON.stringify(item) ?? 'null')
}

/** Prints a binding object on one line with the binding class. */
function printBinding(printer: IPrinter, value: Record<string, unknown>): void {
  /** Entries printed inline. */
  const parts = Object.entries(value)
    .filter(([, item]) => item !== undefined)
    .map(([key, item]) => `${IDENTIFIER.test(key) ? key : quote(key)}: ${inlineValue(item)}`)
  push(printer, Json5Token.binding, `{ ${parts.join(', ')} }`)
}

/**
 * Prints a value as annotated JSON5 tokens: unquoted identifier keys, single-quoted strings,
 * trailing commas, two-space indent, a title comment before each node and notes after bindings and
 * event handlers. Join the token texts for the text; the tokens drive highlighting.
 */
export function printJson5Tokens(
  value: unknown,
  annotations: IJson5Annotations = {}
): readonly IJson5Token[] {
  /** Printer of this call. */
  const printer: IPrinter = { tokens: [], annotations, addresses: addressesOf(value) }
  printValue(printer, value, '')
  return printer.tokens
}

/** Prints a value as annotated JSON5 text. */
export function printJson5(value: unknown, annotations: IJson5Annotations = {}): string {
  return printJson5Tokens(value, annotations)
    .map((token) => token.text)
    .join('')
}
