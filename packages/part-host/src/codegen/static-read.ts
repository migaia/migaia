/**
 * Static AST module reader (using `oxc-parser`) for `@migaia/part-host/codegen`. Extracts exported
 * names, default `defineXXX({...})` config literals, and named plain literals without executing
 * module code.
 */
import { readFileSync } from 'node:fs'
import { parseSync } from 'oxc-parser'

/** Static facts extracted from one unit source file. */
export type IModuleFacts = {
  readonly exports: readonly string[]
  readonly define?: { readonly callee: string; readonly config: Readonly<Record<string, unknown>> }
  readonly literals: ReadonlyMap<string, unknown>
}

/** Evaluates a plain JSON-like AST literal expression; returns `undefined` for non-literals. */
function evalLiteral(node: Record<string, unknown> | null | undefined): unknown {
  if (!node) return undefined
  /** AST node type name. */
  const type = node.type
  if (
    type === 'TSAsExpression' ||
    type === 'TSSatisfiesExpression' ||
    type === 'ParenthesizedExpression'
  )
    return evalLiteral(node.expression as Record<string, unknown>)
  if (type === 'Literal') return node.value
  if (type === 'UnaryExpression' && node.operator === '-') {
    /** Inner numeric literal. */
    const inner = evalLiteral(node.argument as Record<string, unknown>)
    return typeof inner === 'number' ? -inner : undefined
  }
  if (type === 'Identifier' && node.name === 'undefined') return undefined
  if (type === 'ArrayExpression') {
    /** Raw element list. */
    const elements = node.elements as (Record<string, unknown> | null)[]
    return elements.map((el) => evalLiteral(el))
  }
  if (type === 'ObjectExpression') {
    /** Plain JS object constructed from AST properties. */
    const out: Record<string, unknown> = {}
    for (const prop of node.properties as Record<string, unknown>[]) {
      if (prop.type !== 'Property' || prop.computed) continue
      /** Property key AST node. */
      const keyNode = prop.key as Record<string, unknown>
      /** Resolved string key. */
      const key =
        keyNode.type === 'Identifier'
          ? String(keyNode.name)
          : keyNode.type === 'Literal'
            ? String(keyNode.value)
            : undefined
      if (key !== undefined) out[key] = evalLiteral(prop.value as Record<string, unknown>)
    }
    return out
  }
  return undefined
}

/** Unwraps TypeScript cast/satisfies wrappers around an expression. */
function unwrapExpr(
  node: Record<string, unknown> | null | undefined
): Record<string, unknown> | undefined {
  /** Current AST cursor. */
  let cur = node
  while (
    cur &&
    (cur.type === 'TSAsExpression' ||
      cur.type === 'TSSatisfiesExpression' ||
      cur.type === 'ParenthesizedExpression')
  ) {
    cur = cur.expression as Record<string, unknown>
  }
  return cur ?? undefined
}

/** Reads static export and `defineXXX(...)` facts from a TypeScript/TSX unit module. */
export function readCodegenModule(file: string): IModuleFacts {
  /** Raw source text of the module. */
  const source = readFileSync(file, 'utf8')
  /** Parsed OXC AST result. */
  const { program, errors } = parseSync(file, source)
  if (errors.length > 0) throw new Error(`${file}: parse error: ${errors[0].message}`)

  /** Collected named exports. */
  const exports: string[] = []
  /** Collected plain exported constant literals (for store shape discovery). */
  const literals = new Map<string, unknown>()
  /** Default-exported `defineXXX(...)` call, if present. */
  let define:
    | { readonly callee: string; readonly config: Readonly<Record<string, unknown>> }
    | undefined

  for (const stmt of (program as unknown as { body: Record<string, unknown>[] }).body) {
    if (stmt.type === 'ExportNamedDeclaration') {
      /** Declaration node inside `export ...`. */
      const decl = stmt.declaration as Record<string, unknown> | null | undefined
      if (decl?.type === 'FunctionDeclaration' || decl?.type === 'ClassDeclaration') {
        /** Exported identifier node. */
        const id = decl.id as { name?: string } | undefined
        if (id?.name) exports.push(id.name)
      } else if (decl?.type === 'VariableDeclaration') {
        for (const d of decl.declarations as Record<string, unknown>[]) {
          /** Binding identifier. */
          const id = d.id as { type?: string; name?: string } | undefined
          if (id?.type === 'Identifier' && id.name) {
            exports.push(id.name)
            /** Evaluated literal value if the initializer is static. */
            const val = evalLiteral(d.init as Record<string, unknown>)
            if (val !== undefined) literals.set(id.name, val)
          }
        }
      }
      for (const spec of (stmt.specifiers as Record<string, unknown>[] | undefined) ?? []) {
        /** Exported alias name. */
        const exported = spec.exported as { name?: string; value?: string } | undefined
        const name = exported?.name ?? exported?.value
        if (name) exports.push(name)
      }
    } else if (stmt.type === 'ExportDefaultDeclaration') {
      /** Unwrapped default-export expression. */
      const expr = unwrapExpr(stmt.declaration as Record<string, unknown>)
      if (expr?.type === 'CallExpression') {
        /** Callee AST node. */
        const callee = expr.callee as { type?: string; name?: string } | undefined
        /** Argument list of `defineXXX(...)`. */
        const args = expr.arguments as Record<string, unknown>[]
        if (callee?.type === 'Identifier' && callee.name && args.length >= 1) {
          /** Evaluated config literal. */
          const cfg = evalLiteral(args[0])
          if (cfg && typeof cfg === 'object' && !Array.isArray(cfg)) {
            define = { callee: callee.name, config: cfg as Readonly<Record<string, unknown>> }
          }
        }
      }
    }
  }

  return { exports, define, literals }
}
