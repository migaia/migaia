/**
 * Layout tree rewrite: reads the metadata tree (`root`) of a `defineLayout({ ... })` call and
 * writes an edited tree back into the same literal. Only the parts that changed are rewritten:
 * unchanged values keep their exact source text (comments included), and new text follows the
 * repository formatter's layout (single quotes, no semicolons, no trailing commas, 100 columns). A
 * formatted file therefore stays formatted, and writing the previous tree back restores the
 * original bytes, which is what makes an edit undoable.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { parseSync } from 'oxc-parser'
import { isPlain } from './config-rewrite.ts'
import { createHostError, HostErrorCode } from './error-code.ts'
import type { IPageNode } from './scan-types.ts'
import { hostErrorText } from './text.ts'

/** Line width the repository formatter (oxfmt) wraps at. */
const PRINT_WIDTH = 100

/** One indentation level of the repository formatter. */
const INDENT_UNIT = '  '

/** Punctuation that closes or separates a value on its line and counts towards its width. */
const CLOSING_PUNCTUATION = new Set([',', ';', ')', ']', '}'])

/** Wrappers around a literal that the scanner reads through (`as const`, `satisfies`, parentheses). */
const EXPRESSION_WRAPPERS = new Set([
  'TSAsExpression',
  'TSSatisfiesExpression',
  'TSNonNullExpression',
  'ParenthesizedExpression'
])

/** Object keys the formatter prints without quotes. */
const IDENTIFIER_KEY = /^[A-Za-z_$][\w$]*$/

/** Source element indexes sharing one JSON value, with a cursor past the ones already tried. */
type IValueCandidates = {
  readonly indexes: number[]
  next: number
}

/** Rewritten text of one source value and whether it differs from the original. */
type IRendered = {
  readonly text: string
  readonly changed: boolean
}

/** True when `value` is a plain JSON object (not an array or null). */
function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

/** The literal inside type assertions and parentheses, as the scanner reads it. */
function unwrapLiteral(node: any): any {
  /** Current expression. */
  let current = node
  while (current !== undefined && EXPRESSION_WRAPPERS.has(current.type))
    current = current.expression
  return current
}

/** Key name of a plain object property node. */
function propertyName(prop: any): string {
  return prop.key.type === 'Identifier' ? prop.key.name : String(prop.key.value)
}

/** JSON value of a plain literal expression (checked with `isPlain` first). */
function plainValue(node: any): unknown {
  if (node.type === 'ObjectExpression') {
    /** Object built from the properties in source order. */
    const out: Record<string, unknown> = {}
    for (const prop of node.properties) out[propertyName(prop)] = plainValue(prop.value)
    return out
  }
  if (node.type === 'ArrayExpression') return node.elements.map(plainValue)
  if (node.type === 'UnaryExpression') return -(plainValue(node.argument) as number)
  return node.value
}

/** True when the plain literal `node` holds the same JSON value as `value` (key order ignored). */
function plainEqual(node: any, value: unknown): boolean {
  if (node.type === 'ObjectExpression') {
    if (!isRecord(value) || Object.keys(value).length !== node.properties.length) return false
    for (const prop of node.properties) {
      /** Property name. */
      const key = propertyName(prop)
      if (!Object.hasOwn(value, key) || !plainEqual(prop.value, value[key])) return false
    }
    return true
  }
  if (node.type === 'ArrayExpression') {
    if (!Array.isArray(value) || value.length !== node.elements.length) return false
    for (let i = 0; i < value.length; i += 1) {
      if (!plainEqual(node.elements[i], value[i])) return false
    }
    return true
  }
  return !isRecord(value) && !Array.isArray(value) && plainValue(node) === value
}

/** String literal in the formatter's quote style: single quotes unless that needs more escapes. */
function printString(value: string): string {
  /** Double-quoted JSON form, which escapes control characters and backslashes. */
  const json = JSON.stringify(value)
  /** Number of single quotes the text holds. */
  let singles = 0
  /** Number of double quotes the text holds. */
  let doubles = 0
  for (const char of value) {
    if (char === "'") singles += 1
    else if (char === '"') doubles += 1
  }
  if (singles > doubles) return json
  return `'${json.slice(1, -1).replace(/\\"/g, '"').replace(/'/g, "\\'")}'`
}

/** Object key as the formatter prints it: bare when it is an identifier, quoted otherwise. */
function printKey(key: string): string {
  return IDENTIFIER_KEY.test(key) ? key : printString(key)
}

/**
 * True when the formatter always breaks an array onto lines: it has more than one element, and
 * every element is an object with more than one key or every element is an array with more than one
 * item.
 */
function alwaysBreaks(values: readonly unknown[]): boolean {
  if (values.length < 2) return false
  /** True when every element is an object with more than one key. */
  let objects = true
  /** True when every element is an array with more than one item. */
  let arrays = true
  for (const value of values) {
    if (!isRecord(value) || Object.keys(value).length < 2) objects = false
    if (!Array.isArray(value) || value.length < 2) arrays = false
  }
  return objects || arrays
}

/**
 * True when the formatter prints an array on one line: nothing forces a break, no element spans
 * lines, and `[a, b]` fits in `PRINT_WIDTH` from `column` with `tail` characters after it.
 */
function arrayFitsInline(
  values: readonly unknown[],
  texts: readonly string[],
  column: number,
  tail: number
): boolean {
  /** Single-line form. */
  const inline = `[${texts.join(', ')}]`
  return (
    !alwaysBreaks(values) && !inline.includes('\n') && column + inline.length + tail <= PRINT_WIDTH
  )
}

/**
 * Lays out the printed elements of an array: on one line when the formatter would, otherwise one
 * element per line at one level deeper than `indent`.
 */
function layoutArray(
  values: readonly unknown[],
  texts: readonly string[],
  indent: string,
  column: number,
  tail: number
): string {
  if (texts.length === 0) return '[]'
  if (arrayFitsInline(values, texts, column, tail)) return `[${texts.join(', ')}]`
  /** Element indentation. */
  const inner = `${indent}${INDENT_UNIT}`
  return `[\n${inner}${texts.join(`,\n${inner}`)}\n${indent}]`
}

/**
 * Prints a JSON value as formatted TypeScript, starting at `column` on a line indented by `indent`
 * and followed by `tail` characters on that line.
 */
function printValue(value: unknown, indent: string, column: number, tail: number): string {
  /** Indentation of nested lines. */
  const inner = `${indent}${INDENT_UNIT}`
  if (Array.isArray(value)) {
    /** Printed elements, each placed as if on its own line. */
    const texts = value.map((item, i) =>
      printValue(item, inner, inner.length, i < value.length - 1 ? 1 : 0)
    )
    return layoutArray(value, texts, indent, column, tail)
  }
  if (isRecord(value)) {
    /** Keys with a value (an `undefined` value is no key). */
    const keys = Object.keys(value).filter((key) => value[key] !== undefined)
    if (keys.length === 0) return '{}'
    /** Printed `key: value` entries, each placed as if on its own line. */
    const entries: string[] = []
    for (let i = 0; i < keys.length; i += 1) {
      /** Printed key. */
      const key = printKey(keys[i])
      entries.push(
        `${key}: ${printValue(value[keys[i]], inner, inner.length + key.length + 2, i < keys.length - 1 ? 1 : 0)}`
      )
    }
    /** Single-line form. */
    const inline = `{ ${entries.join(', ')} }`
    if (!inline.includes('\n') && column + inline.length + tail <= PRINT_WIDTH) return inline
    return `{\n${inner}${entries.join(`,\n${inner}`)}\n${indent}}`
  }
  if (typeof value === 'string') return printString(value)
  return JSON.stringify(value) ?? 'null'
}

/**
 * The `root` literal of one layout file, with the source text it came from. `write` rewrites the
 * literal to an edited tree, changing only the text of values that differ. Open one with
 * `LayoutTreeSource.open`.
 */
export class LayoutTreeSource {
  /** Absolute path of the layout file. */
  readonly #file: string
  /** File text the AST offsets point into. */
  readonly #source: string
  /** AST of the `root` property value. */
  readonly #rootNode: any

  /** Holds one parsed file; `open` finds the root literal. */
  private constructor(file: string, source: string, rootNode: any) {
    this.#file = file
    this.#source = source
    this.#rootNode = rootNode
  }

  /**
   * Reads and parses `file`. Returns `undefined` when the default export `defineXXX({ ... })` has
   * no `root` (a component layout). Throws `PARSE_FAILED` on a syntax error and
   * `CONFIG_NOT_LITERAL` when `root` is not a plain literal.
   */
  static open(file: string): LayoutTreeSource | undefined {
    /** File text. */
    const source = readFileSync(file, 'utf8')
    const { program, errors } = parseSync(file, source)
    if (errors.length > 0) {
      throw createHostError(
        HostErrorCode.PARSE_FAILED,
        hostErrorText.parseFailed(file, errors[0].message)
      )
    }
    /** Default export statement. */
    const exp = (program as any).body.find((s: any) => s.type === 'ExportDefaultDeclaration')
    /** Config object passed to `defineXXX(...)`. */
    const config = unwrapLiteral(
      exp?.declaration?.type === 'CallExpression' ? exp.declaration.arguments[0] : undefined
    )
    /** `root` property of the config object. */
    const rootProp =
      config?.type === 'ObjectExpression'
        ? config.properties.find(
            (p: any) => p.type === 'Property' && !p.computed && propertyName(p) === 'root'
          )
        : undefined
    if (rootProp === undefined) return undefined
    /** Root literal inside any type assertion. */
    const rootNode = unwrapLiteral(rootProp.value)
    if (rootNode?.type !== 'ObjectExpression' || !isPlain(rootNode)) {
      throw createHostError(HostErrorCode.CONFIG_NOT_LITERAL, hostErrorText.configNotLiteral(file))
    }
    return new LayoutTreeSource(file, source, rootNode)
  }

  /** The metadata tree as a fresh JSON value. */
  root(): IPageNode {
    return plainValue(this.#rootNode) as IPageNode
  }

  /**
   * File text with the tree literal replaced by `nextRoot`, rewriting only the literal text that
   * differs; the read text itself when nothing changed. Writes nothing.
   */
  render(nextRoot: IPageNode): string {
    /** Start offset of the root literal. */
    const start = this.#rootNode.start
    /** Rewritten root literal. */
    const rendered = this.#render(
      this.#rootNode,
      nextRoot,
      this.#indentAt(start),
      start - this.#lineStart(start),
      this.#tailAt(this.#rootNode.end)
    )
    if (!rendered.changed) return this.#source
    return `${this.#source.slice(0, start)}${rendered.text}${this.#source.slice(this.#rootNode.end)}`
  }

  /** Writes `nextRoot` into the file; leaves the file untouched when nothing changed. */
  write(nextRoot: IPageNode): void {
    /** New file text. */
    const text = this.render(nextRoot)
    if (text !== this.#source) writeFileSync(this.#file, text)
  }

  /** Offset of the first character of the line holding `offset`. */
  #lineStart(offset: number): number {
    return this.#source.lastIndexOf('\n', offset - 1) + 1
  }

  /** Leading whitespace of the line holding `offset`. */
  #indentAt(offset: number): string {
    /** Line start offset. */
    const start = this.#lineStart(offset)
    /** End of the leading whitespace. */
    let end = start
    while (this.#source[end] === ' ' || this.#source[end] === '\t') end += 1
    return this.#source.slice(start, end)
  }

  /**
   * Number of closing punctuation characters right after `offset` (`,`, `)`, …). A trailing comment
   * does not count: the formatter leaves it out of the width.
   */
  #tailAt(offset: number): number {
    /** Scan offset. */
    let at = offset
    while (CLOSING_PUNCTUATION.has(this.#source[at])) at += 1
    return at - offset
  }

  /**
   * True when the single-line source of `node` still fits where it now sits. A kept element can
   * gain a comma after it, and the formatter then breaks it when it no longer fits.
   */
  #fitsAt(node: any, column: number, tail: number): boolean {
    return column + (node.end - node.start) + tail <= PRINT_WIDTH
  }

  /** True when the source text of `node` spans more than one line. */
  #multiline(node: any): boolean {
    /** First line break at or after the node start. */
    const lineBreak = this.#source.indexOf('\n', node.start)
    return lineBreak !== -1 && lineBreak < node.end
  }

  /** Rewritten text of the value `node` so that it holds `next`. */
  #render(node: any, next: unknown, indent: string, column: number, tail: number): IRendered {
    if (node.type === 'ObjectExpression' && isRecord(next) && this.#multiline(node)) {
      return this.#renderObject(node, next, indent, column, tail)
    }
    if (node.type === 'ArrayExpression' && Array.isArray(next)) {
      return this.#renderArray(node, next, indent, column, tail)
    }
    if (
      plainEqual(node, next) &&
      (!(node.type === 'ObjectExpression') || this.#fitsAt(node, column, tail))
    ) {
      return { text: this.#source.slice(node.start, node.end), changed: false }
    }
    return { text: printValue(next, indent, column, tail), changed: true }
  }

  /**
   * Rewrites a multi-line object in place: changed values are rewritten, removed keys lose their
   * line, and new keys are appended after the last kept key. The formatter keeps an object broken
   * when its source is, so the remaining lines stay as they are.
   */
  #renderObject(
    node: any,
    next: Readonly<Record<string, unknown>>,
    indent: string,
    column: number,
    tail: number
  ): IRendered {
    /** Source properties in order. */
    const props: readonly any[] = node.properties
    /** Source property names. */
    const present = new Set<string>()
    /** Index of the last property `next` keeps. */
    let lastKept = -1
    for (let i = 0; i < props.length; i += 1) {
      /** Property name. */
      const key = propertyName(props[i])
      present.add(key)
      if (Object.hasOwn(next, key) && next[key] !== undefined) lastKept = i
    }
    if (lastKept === -1) return { text: printValue(next, indent, column, tail), changed: true }
    /** Keys `next` adds, in its order. */
    const added = Object.keys(next).filter((key) => !present.has(key) && next[key] !== undefined)
    /** Output text pieces. */
    const pieces: string[] = []
    /** Source offset copied up to so far. */
    let cursor = node.start
    /** True once any piece differs from the source. */
    let changed = false
    for (let i = 0; i < props.length; i += 1) {
      /** Source property. */
      const prop = props[i]
      /** Property name. */
      const key = propertyName(prop)
      if (!Object.hasOwn(next, key) || next[key] === undefined) {
        pieces.push(this.#source.slice(cursor, this.#lineStart(prop.start)))
        cursor = this.#afterRemovedLine(prop.end)
        changed = true
        continue
      }
      /** Rewritten value. */
      const value = this.#render(
        prop.value,
        next[key],
        this.#indentAt(prop.start),
        prop.value.start - this.#lineStart(prop.value.start),
        this.#tailAt(prop.value.end)
      )
      if (value.changed) {
        pieces.push(this.#source.slice(cursor, prop.value.start), value.text)
        cursor = prop.value.end
        changed = true
      }
      if (i === lastKept) {
        pieces.push(this.#source.slice(cursor, prop.end))
        cursor = prop.end
        if (added.length > 0) {
          pieces.push(this.#printAdded(added, next, this.#indentAt(props[0].start)))
          changed = true
        }
        if (i < props.length - 1) cursor = this.#skipComma(cursor, pieces)
      }
    }
    if (!changed) return { text: this.#source.slice(node.start, node.end), changed: false }
    pieces.push(this.#source.slice(cursor, node.end))
    return { text: pieces.join(''), changed: true }
  }

  /** `,\n<indent>key: value` lines for keys appended to a multi-line object. */
  #printAdded(
    keys: readonly string[],
    next: Readonly<Record<string, unknown>>,
    inner: string
  ): string {
    /** Printed lines. */
    const lines: string[] = []
    for (let i = 0; i < keys.length; i += 1) {
      /** Printed key. */
      const key = printKey(keys[i])
      /** Printed value. */
      const value = printValue(
        next[keys[i]],
        inner,
        inner.length + key.length + 2,
        i < keys.length - 1 ? 1 : 0
      )
      lines.push(`,\n${inner}${key}: ${value}`)
    }
    return lines.join('')
  }

  /**
   * Drops the comma after the last kept property when every property after it was removed (no
   * trailing commas). Returns the new cursor; copies the skipped whitespace into `pieces`.
   */
  #skipComma(cursor: number, pieces: string[]): number {
    /** Scan offset. */
    let at = cursor
    while (this.#source[at] === ' ' || this.#source[at] === '\t') at += 1
    if (this.#source[at] !== ',') return cursor
    pieces.push(this.#source.slice(cursor, at))
    return at + 1
  }

  /** Offset after a removed property: past its comma, trailing blanks and line break. */
  #afterRemovedLine(end: number): number {
    /** Scan offset. */
    let at = end
    while (this.#source[at] === ' ' || this.#source[at] === '\t') at += 1
    if (this.#source[at] === ',') at += 1
    while (this.#source[at] === ' ' || this.#source[at] === '\t') at += 1
    if (this.#source[at] === '\n') at += 1
    return at
  }

  /**
   * Rewrites an array. Each new element reuses a source element (matched by `id`, else by equal
   * value) and is rewritten from it, so moved and kept nodes keep their text; other elements are
   * printed. A broken array whose elements stay in place is patched element by element; any other
   * change lays the array out again.
   */
  #renderArray(
    node: any,
    next: readonly unknown[],
    indent: string,
    column: number,
    tail: number
  ): IRendered {
    /** Source elements. */
    const elements: readonly any[] = node.elements
    /** True when the source array spans several lines. */
    const multiline = this.#multiline(node)
    if (!multiline && plainEqual(node, next) && this.#fitsAt(node, column, tail)) {
      return { text: this.#source.slice(node.start, node.end), changed: false }
    }
    /** Element indentation. */
    const inner =
      multiline && elements.length > 0
        ? this.#indentAt(elements[0].start)
        : `${indent}${INDENT_UNIT}`
    /** Source element index by node `id`. */
    const byId = new Map<string, number>()
    for (let i = 0; i < elements.length; i += 1) {
      /** Source `id` of the element. */
      const id = sourceId(elements[i])
      if (id !== undefined && !byId.has(id)) byId.set(id, i)
    }
    /** Source element indexes by printed value, built when first needed. */
    let byValue: Map<string, IValueCandidates> | undefined
    /** Source elements already reused. */
    const claimed = new Set<number>()
    /** Rewritten element texts. */
    const texts: string[] = []
    /** True when every element reuses the source element at its own index. */
    let inPlace = next.length === elements.length
    /** True once any element differs from the source. */
    let changed = next.length !== elements.length
    for (let i = 0; i < next.length; i += 1) {
      /** New element value. */
      const value = next[i]
      /** Node id of the new element. */
      const id = isRecord(value) && typeof value.id === 'string' ? value.id : undefined
      /** Reused source element index. */
      let match = id === undefined ? undefined : byId.get(id)
      if (match !== undefined && claimed.has(match)) match = undefined
      if (match === undefined) {
        byValue ??= indexByValue(elements)
        match = takeUnclaimed(byValue.get(JSON.stringify(value)), claimed)
      }
      if (match !== i) inPlace = false
      if (match === undefined) {
        texts.push(printValue(value, inner, inner.length, i < next.length - 1 ? 1 : 0))
        changed = true
        continue
      }
      claimed.add(match)
      /** Element rewritten from its source element. */
      const rendered = this.#render(
        elements[match],
        value,
        inner,
        inner.length,
        i < next.length - 1 ? 1 : 0
      )
      texts.push(rendered.text)
      if (rendered.changed || match !== i) changed = true
    }
    // A kept broken array is joined when it now fits on one line, as the formatter would.
    if (!changed && !(multiline && arrayFitsInline(next, texts, column, tail))) {
      return { text: this.#source.slice(node.start, node.end), changed: false }
    }
    /** New layout of the whole array. */
    const laidOut = layoutArray(next, texts, indent, column, tail)
    if (!(inPlace && multiline && laidOut.includes('\n'))) return { text: laidOut, changed: true }
    return { text: this.#patchElements(node, texts), changed: true }
  }

  /** Source text of a broken array with each element replaced by its rewritten text. */
  #patchElements(node: any, texts: readonly string[]): string {
    /** Output text pieces. */
    const pieces: string[] = []
    /** Source offset copied up to so far. */
    let cursor = node.start
    for (let i = 0; i < texts.length; i += 1) {
      /** Source element. */
      const element = node.elements[i]
      pieces.push(this.#source.slice(cursor, element.start), texts[i])
      cursor = element.end
    }
    pieces.push(this.#source.slice(cursor, node.end))
    return pieces.join('')
  }
}

/** String `id` of a plain object element, or `undefined`. */
function sourceId(element: any): string | undefined {
  if (element.type !== 'ObjectExpression') return undefined
  for (const prop of element.properties) {
    if (propertyName(prop) === 'id' && typeof prop.value.value === 'string') return prop.value.value
  }
  return undefined
}

/** Source element indexes grouped by their JSON value. */
function indexByValue(elements: readonly any[]): Map<string, IValueCandidates> {
  /** Indexes by JSON text, in source order. */
  const out = new Map<string, IValueCandidates>()
  for (let i = 0; i < elements.length; i += 1) {
    /** JSON text of the element. */
    const key = JSON.stringify(plainValue(elements[i]))
    /** Indexes sharing that text. */
    const group = out.get(key)
    if (group === undefined) out.set(key, { indexes: [i], next: 0 })
    else group.indexes.push(i)
  }
  return out
}

/** First candidate index not yet claimed; the cursor only moves forward, so all takes are linear. */
function takeUnclaimed(
  candidates: IValueCandidates | undefined,
  claimed: ReadonlySet<number>
): number | undefined {
  if (candidates === undefined) return undefined
  while (
    candidates.next < candidates.indexes.length &&
    claimed.has(candidates.indexes[candidates.next])
  ) {
    candidates.next += 1
  }
  if (candidates.next === candidates.indexes.length) return undefined
  candidates.next += 1
  return candidates.indexes[candidates.next - 1]
}
