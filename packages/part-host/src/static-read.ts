/**
 * Static module reading: configs are plain data, so the scanner reads them from the AST instead of
 * importing the module. This never runs material code, never sees a stale module cache, and keeps
 * the scan independent of React or any runtime dependency of the materials.
 */
import { readFileSync } from 'node:fs'
import { parseSync } from 'oxc-parser'
import { createHostError, HostErrorCode } from './error-code.ts'
import { hostErrorText } from './text.ts'

/** What the scanner needs from one module. */
export type IModuleFacts = {
  /** The default export's `defineXXX` call: its callee name and literal argument. */
  readonly define?: { readonly callee: string; readonly config: Record<string, unknown> }
  /** Plain object literal default export (used by `part.config.ts` when not wrapped in a call). */
  readonly defaultLiteral?: Record<string, unknown>
  /** Named exports (the materials) stored as a Set for O(1) lookups. */
  readonly exports: ReadonlySet<string>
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
 * imports.
 */
export function readModule(file: string): IModuleFacts {
  /** UTF-8 source text of the module. */
  const source = readFileSync(file, 'utf8')
  const { program, errors } = parseSync(file, source)
  if (errors.length > 0) {
    throw createHostError(
      HostErrorCode.PARSE_FAILED,
      hostErrorText.parseFailed(file, errors[0].message)
    )
  }
  /** Set of all named export identifiers. */
  const exports = new Set<string>()
  /** Plain-literal named `const` export values. */
  const literals = new Map<string, unknown>()
  /** Non-type top-level import specifiers in declaration order. */
  const runtimeImports: string[] = []
  /** Default export `defineXXX(...)` call metadata. */
  let define: IModuleFacts['define']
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
        const config = decl.arguments.length === 0 ? {} : evaluate(decl.arguments[0])
        if (
          config === NOT_LITERAL ||
          typeof config !== 'object' ||
          config === null ||
          Array.isArray(config)
        ) {
          throw createHostError(
            HostErrorCode.CONFIG_NOT_LITERAL,
            hostErrorText.configNotLiteral(file)
          )
        }
        define = { callee: decl.callee.name, config: config as Record<string, unknown> }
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
    }
    if (decl?.type === 'VariableDeclaration') {
      for (const variable of decl.declarations) {
        if (variable.id?.type === 'Identifier') {
          exports.add(variable.id.name)
          /** Evaluated plain literal initializer, if applicable. */
          const value = evaluate(variable.init)
          if (value !== NOT_LITERAL) literals.set(variable.id.name, value)
        }
      }
    }
    for (const spec of statement.specifiers ?? []) {
      exports.add(spec.exported.name ?? spec.exported.value)
    }
  }
  return { define, defaultLiteral, exports, literals, runtimeImports }
}
