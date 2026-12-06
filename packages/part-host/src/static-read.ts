/**
 * Static module reading: configs are plain data, so the scanner reads them from the AST instead of
 * importing the module. This never runs material code, never sees a stale module cache, and keeps
 * the scan independent of React or any runtime dependency of the materials.
 */
import { readFileSync } from 'node:fs'
import { parseSync } from 'oxc-parser'
import { DEFINE_CALL_TO_KIND, type IExtractedDefineMetadata } from './define-extract.ts'
import { createHostError, HostErrorCode } from './error-code.ts'
import { buildLineStarts, offsetToLineCol, type ILineCol } from './loc.ts'
import { hostErrorText } from './text.ts'

/** What the scanner needs from one module. */
export type IModuleFacts = {
  /** The default export's `defineXXX` call: its callee name and literal argument. */
  readonly define?: { readonly callee: string; readonly config: Record<string, unknown> }
  /** 1-based `{ line, column }` of the `defineXXX(...)` call, when present. */
  readonly defineLoc?: ILineCol
  /** 1-based `{ line, column }` of each top-level key inside `defineXXX({ ... })`. */
  readonly configKeyLocs: ReadonlyMap<string, ILineCol>
  /**
   * Location of each node of the config's metadata tree (`root`), keyed by JSON pointer (`/root`,
   * `/root/children/0`, …): the node's `id` key, or the node object when it has none.
   */
  readonly treeLocs: ReadonlyMap<string, ILineCol>
  /** Plain object literal default export (used by `part.config.ts` when not wrapped in a call). */
  readonly defaultLiteral?: Record<string, unknown>
  /** Named exports (the materials) stored as a Set for O(1) lookups. */
  readonly exports: ReadonlySet<string>
  /** 1-based `{ line, column }` of each named export declaration. */
  readonly exportLocs: ReadonlyMap<string, ILineCol>
  /** Literal value of each named `const` export that is a plain literal (used for store shapes). */
  readonly literals: ReadonlyMap<string, unknown>
  /** Runtime (non-type) import specifiers declared at the top level of the module. */
  readonly runtimeImports: readonly string[]
}

/** Sentinel for an expression that is not a plain literal. */
const NOT_LITERAL = Symbol('not-literal')

/** Evaluates a plain literal expression (objects, arrays, primitives; `as`/`satisfies` unwrapped). */
function evaluate(node: any): unknown {
  switch (node?.type) {
    case 'Literal':
      return node.value
    case 'TSAsExpression':
    case 'TSSatisfiesExpression':
    case 'TSNonNullExpression':
    case 'ParenthesizedExpression':
      return evaluate(node.expression)
    case 'UnaryExpression':
      if (node.operator === '-') {
        /** Evaluated operand of unary negation. */
        const value = evaluate(node.argument)
        return typeof value === 'number' ? -value : NOT_LITERAL
      }
      return NOT_LITERAL
    case 'TemplateLiteral':
      return node.expressions.length === 0 ? node.quasis[0].value.cooked : NOT_LITERAL
    case 'ArrayExpression': {
      /** Evaluated literal array elements. */
      const out: unknown[] = []
      for (const element of node.elements) {
        /** Evaluated element value. */
        const value = evaluate(element)
        if (value === NOT_LITERAL) return NOT_LITERAL
        out.push(value)
      }
      return out
    }
    case 'ObjectExpression': {
      /** Evaluated plain object literal entries. */
      const out: Record<string, unknown> = {}
      for (const prop of node.properties) {
        if (prop.type !== 'Property' || prop.computed) return NOT_LITERAL
        /** Property key string. */
        const key = prop.key.type === 'Identifier' ? prop.key.name : prop.key.value
        /** Evaluated property value. */
        const value = evaluate(prop.value)
        if (value === NOT_LITERAL) return NOT_LITERAL
        out[String(key)] = value
      }
      return out
    }
    default:
      return NOT_LITERAL
  }
}

/** Unwraps TypeScript `as` / `satisfies` / parenthesized wrapper expressions. */
function unwrapExpression(node: any): any {
  /** Current AST node being unwrapped. */
  let cur = node
  while (
    cur?.type === 'TSAsExpression' ||
    cur?.type === 'TSSatisfiesExpression' ||
    cur?.type === 'TSNonNullExpression' ||
    cur?.type === 'ParenthesizedExpression'
  ) {
    cur = cur.expression
  }
  return cur
}

/** Name of a non-computed object property key, or `undefined`. */
function propertyKey(prop: any): string | undefined {
  if (prop?.type !== 'Property' || prop.computed) return undefined
  /** Identifier name or literal key value. */
  const key = prop.key?.type === 'Identifier' ? prop.key.name : prop.key?.value
  return typeof key === 'string' ? key : undefined
}

/**
 * Records the location of the metadata-tree node at `pointer` (its `id` key, or the object) and of
 * every node under its `children`, in one pass over the tree.
 */
function indexTreeNodeLocs(
  node: any,
  pointer: string,
  lineStarts: readonly number[],
  out: Map<string, ILineCol>
): void {
  /** Unwrapped node expression. */
  const object = unwrapExpression(node)
  if (object?.type !== 'ObjectExpression' || typeof object.start !== 'number') return
  /** Offset reported for the node: its `id` key when present. */
  let offset: number = object.start
  for (const prop of object.properties ?? []) {
    /** Property key name. */
    const key = propertyKey(prop)
    if (key === 'id' && typeof prop.start === 'number') offset = prop.start
    if (key !== 'children') continue
    /** Unwrapped children array. */
    const children = unwrapExpression(prop.value)
    if (children?.type !== 'ArrayExpression') continue
    for (let i = 0; i < children.elements.length; i += 1) {
      indexTreeNodeLocs(children.elements[i], `${pointer}/children/${i}`, lineStarts, out)
    }
  }
  out.set(pointer, offsetToLineCol(lineStarts, offset))
}

/** True when an ImportDeclaration imports at least one runtime (non-type) binding. */
export function isRuntimeImportDeclaration(statement: any): boolean {
  if (statement?.type !== 'ImportDeclaration') return false
  if (statement.importKind === 'type') return false
  /** Import specifier list (`import { ... }` or side-effect import when empty). */
  const specifiers: readonly any[] = statement.specifiers ?? []
  if (specifiers.length === 0) return true
  for (const spec of specifiers) {
    if (spec.importKind !== 'type') return true
  }
  return false
}

/**
 * Reads one module's define call, plain default literal, named exports, literal consts, and runtime
 * imports directly from UTF-8 source text using `oxc-parser` (zero `eval`).
 */
export function readModuleSource(filename: string, source: string): IModuleFacts {
  const { program, errors } = parseSync(filename, source)
  if (errors.length > 0) {
    throw createHostError(
      HostErrorCode.PARSE_FAILED,
      hostErrorText.parseFailed(filename, errors[0].message)
    )
  }
  /** Precomputed 0-based line start offsets for O(log lines) AST location lookups. */
  const lineStarts = buildLineStarts(source)
  /** Set of all named export identifiers. */
  const exports = new Set<string>()
  /** 1-based `{ line, column }` of each named export. */
  const exportLocs = new Map<string, ILineCol>()
  /** 1-based `{ line, column }` of each top-level key inside `defineXXX({ ... })`. */
  const configKeyLocs = new Map<string, ILineCol>()
  /** Metadata-tree node locations keyed by JSON pointer. */
  const treeLocs = new Map<string, ILineCol>()
  /** Plain-literal named `const` export values. */
  const literals = new Map<string, unknown>()
  /** Non-type top-level import specifiers in declaration order. */
  const runtimeImports: string[] = []
  /** Default export `defineXXX(...)` call metadata. */
  let define: IModuleFacts['define']
  /** 1-based `{ line, column }` of the `defineXXX(...)` call. */
  let defineLoc: ILineCol | undefined
  /** Default export plain object literal (for `part.config.ts`). */
  let defaultLiteral: Record<string, unknown> | undefined

  for (const statement of (program as any).body) {
    if (isRuntimeImportDeclaration(statement) && typeof statement.source?.value === 'string') {
      runtimeImports.push(statement.source.value)
      continue
    }
    if (statement.type === 'ExportDefaultDeclaration') {
      /** Unwrapped default export expression. */
      const decl = unwrapExpression(statement.declaration)
      if (decl?.type === 'CallExpression' && decl.callee?.type === 'Identifier') {
        /** Evaluated config object literal argument. */
        const arg0 = decl.arguments.length === 0 ? undefined : unwrapExpression(decl.arguments[0])
        const config = arg0 === undefined ? {} : evaluate(arg0)
        if (
          config === NOT_LITERAL ||
          typeof config !== 'object' ||
          config === null ||
          Array.isArray(config)
        ) {
          throw createHostError(
            HostErrorCode.CONFIG_NOT_LITERAL,
            hostErrorText.configNotLiteral(filename)
          )
        }
        define = { callee: decl.callee.name, config: config as Record<string, unknown> }
        if (typeof decl.start === 'number') defineLoc = offsetToLineCol(lineStarts, decl.start)
        if (arg0?.type === 'ObjectExpression') {
          for (const prop of arg0.properties ?? []) {
            if (prop.type === 'Property' && !prop.computed && typeof prop.start === 'number') {
              const key = prop.key?.type === 'Identifier' ? prop.key.name : prop.key?.value
              if (typeof key === 'string') {
                configKeyLocs.set(key, offsetToLineCol(lineStarts, prop.start))
              }
              if (key === 'root') indexTreeNodeLocs(prop.value, '/root', lineStarts, treeLocs)
            }
          }
        }
      } else if (decl?.type === 'ObjectExpression') {
        /** Evaluated default object literal. */
        const value = evaluate(decl)
        if (
          value !== NOT_LITERAL &&
          typeof value === 'object' &&
          value !== null &&
          !Array.isArray(value)
        ) {
          defaultLiteral = value as Record<string, unknown>
        }
      }
      continue
    }
    if (statement.type !== 'ExportNamedDeclaration') continue
    /** Exported declaration AST node, if inline. */
    const decl = statement.declaration
    if ((decl?.type === 'FunctionDeclaration' || decl?.type === 'ClassDeclaration') && decl.id) {
      exports.add(decl.id.name)
      if (typeof decl.start === 'number') {
        exportLocs.set(decl.id.name, offsetToLineCol(lineStarts, decl.start))
      }
    }
    if (decl?.type === 'VariableDeclaration') {
      for (const variable of decl.declarations) {
        if (variable.id?.type === 'Identifier') {
          exports.add(variable.id.name)
          if (typeof variable.start === 'number') {
            exportLocs.set(variable.id.name, offsetToLineCol(lineStarts, variable.start))
          }
          /** Evaluated plain literal initializer, if applicable. */
          const value = evaluate(variable.init)
          if (value !== NOT_LITERAL) literals.set(variable.id.name, value)
        }
      }
    }
    for (const spec of statement.specifiers ?? []) {
      const expName = String(spec.exported.name ?? spec.exported.value)
      exports.add(expName)
      if (typeof spec.start === 'number') {
        exportLocs.set(expName, offsetToLineCol(lineStarts, spec.start))
      }
    }
  }
  return {
    define,
    ...(defineLoc === undefined ? {} : { defineLoc }),
    configKeyLocs,
    treeLocs,
    defaultLiteral,
    exports,
    exportLocs,
    literals,
    runtimeImports
  }
}

/** Reads one module file from disk using `readModuleSource` (`oxc-parser`, zero `eval`). */
export function readModule(file: string): IModuleFacts {
  return readModuleSource(file, readFileSync(file, 'utf8'))
}

/**
 * Extracts structured metadata and exported symbols from a `defineXXX(...)` TypeScript/TSX source
 * string using `oxc-parser` (`readModuleSource`), replacing hand-written object-literal scanning.
 */
export function extractDefineMetadataWithOxc(
  code: string,
  filename = 'unit.tsx'
): IExtractedDefineMetadata {
  let facts: IModuleFacts
  try {
    facts = readModuleSource(filename, code)
  } catch (err) {
    return {
      valid: false,
      error: err instanceof Error ? err.message : String(err)
    }
  }
  if (facts.define === undefined) {
    return {
      valid: false,
      error:
        'Code must include `export default defineXXX({ ... })` (e.g. defineEffect, defineStore, defineTheme)'
    }
  }
  /** Canonical define helper name (e.g. `defineEffect`). */
  const defineCall = facts.define.callee
  /** Mapped governed asset kind. */
  const kind = DEFINE_CALL_TO_KIND[defineCall]
  if (kind === undefined) {
    return {
      valid: false,
      error: `Unsupported define helper "${defineCall}". Expected one of: ${Object.keys(DEFINE_CALL_TO_KIND).join(', ')}`
    }
  }
  return {
    valid: true,
    defineCall,
    kind,
    exports: [...facts.exports],
    metadata: { kind, ...facts.define.config }
  }
}

/** Edit name used in the refusal text of `setDefineConfigText`. */
const SET_CONFIG_TEXT_COMMAND = 'set-config-text'

/** Default-export `defineXXX(...)` config object of `program`, or undefined when there is none. */
function defineConfigObject(program: any): any {
  for (const statement of program.body) {
    if (statement.type !== 'ExportDefaultDeclaration') continue
    /** Unwrapped default export expression. */
    const decl = unwrapExpression(statement.declaration)
    if (decl?.type !== 'CallExpression' || decl.callee?.type !== 'Identifier') return undefined
    /** First call argument. */
    const arg0 = decl.arguments.length === 0 ? undefined : unwrapExpression(decl.arguments[0])
    return arg0?.type === 'ObjectExpression' ? arg0 : undefined
  }
  return undefined
}

/** Value node of the property named `key` in `object`, or undefined. One pass over its properties. */
function propertyValue(object: any, key: string): any {
  for (const prop of object.properties ?? []) {
    if (propertyKey(prop) === key) return unwrapExpression(prop.value)
  }
  return undefined
}

/** `value` as a single-quoted TypeScript string literal. */
function singleQuoted(value: string): string {
  /** Escaped body: backslash first, then the quote and line breaks. */
  const body = value
    .replaceAll('\\', '\\\\')
    .replaceAll("'", "\\'")
    .replaceAll('\n', '\\n')
    .replaceAll('\r', '\\r')
  return `'${body}'`
}

/** Matches a key that needs no quotes in an object literal. */
const IDENTIFIER_KEY = /^[A-Za-z_$][\w$]*$/

/**
 * `code` with `key: value` added as the last property of `object`: after its last property, or
 * inside its braces when it has none. The key is bare when it is an identifier, else
 * single-quoted.
 */
function withAddedProperty(code: string, object: any, key: string, value: string): string {
  /** Property text. */
  const entry = `${IDENTIFIER_KEY.test(key) ? key : singleQuoted(key)}: ${singleQuoted(value)}`
  /** Last existing property. */
  const last = object.properties.at(-1)
  if (last !== undefined) return `${code.slice(0, last.end)}, ${entry}${code.slice(last.end)}`
  return `${code.slice(0, object.start)}{ ${entry} }${code.slice(object.end)}`
}

/**
 * Source of `code` with the text at `path` of its `export default defineXXX({ ... })` config
 * replaced by `value`, written as a single-quoted literal. Every other byte is kept, so comments
 * and layout survive. A missing last key is added to the object that should hold it. Throws
 * `PARSE_FAILED` for invalid source, `INVALID_DEFAULT_EXPORT` without a define call,
 * `EDIT_TARGET_NOT_FOUND` when an earlier key of `path` is missing and `EDIT_INVALID_COMMAND` when
 * `path` ends at something other than a plain string.
 */
export function setDefineConfigText(
  code: string,
  path: readonly string[],
  value: string,
  filename = 'unit.tsx'
): string {
  const { program, errors } = parseSync(filename, code)
  if (errors.length > 0) {
    throw createHostError(
      HostErrorCode.PARSE_FAILED,
      hostErrorText.parseFailed(filename, errors[0].message)
    )
  }
  /** Node reached so far along `path`. */
  let node = defineConfigObject(program)
  if (node === undefined) {
    throw createHostError(
      HostErrorCode.INVALID_DEFAULT_EXPORT,
      hostErrorText.invalidDefaultExport(filename, 'defineXXX')
    )
  }
  for (let i = 0; i < path.length; i += 1) {
    /** Object holding this key. */
    const parent = node
    node = parent?.type === 'ObjectExpression' ? propertyValue(parent, path[i]!) : undefined
    if (node === undefined && i === path.length - 1 && parent?.type === 'ObjectExpression') {
      return withAddedProperty(code, parent, path[i]!, value)
    }
    if (node === undefined) {
      throw createHostError(
        HostErrorCode.EDIT_TARGET_NOT_FOUND,
        hostErrorText.configTextPathMissing(path.join('.'))
      )
    }
  }
  /** Whether the target is a plain string, quoted or a template without expressions. */
  const isText =
    (node.type === 'Literal' && typeof node.value === 'string') ||
    (node.type === 'TemplateLiteral' && node.expressions.length === 0)
  if (!isText) {
    throw createHostError(
      HostErrorCode.EDIT_INVALID_COMMAND,
      hostErrorText.editInvalidCommand(
        SET_CONFIG_TEXT_COMMAND,
        hostErrorText.configTextNotText(path.join('.'))
      )
    )
  }
  return `${code.slice(0, node.start)}${singleQuoted(value)}${code.slice(node.end)}`
}
