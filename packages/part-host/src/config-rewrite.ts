/**
 * Config rewrite: the editor changes a unit's config (the object literal passed to the default
 * export's `defineXXX(...)` call) without touching the materials. Only the object literal's text is
 * replaced; everything else in the file stays byte-for-byte. A config that is not a plain literal
 * is refused with coded error `CONFIG_NOT_LITERAL` so the user edits it in the IDE.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { parseSync } from 'oxc-parser'
import { createHostError, HostErrorCode } from './error-code.ts'
import { hostErrorText } from './text.ts'

/** TS object-literal text of a plain JSON-like value (keys unquoted when they are identifiers). */
export function literal(value: unknown, indent = ''): string {
  if (Array.isArray(value)) return `[${value.map((v) => literal(v, indent)).join(', ')}]`
  if (value && typeof value === 'object') {
    /** Indentation level for nested properties. */
    const inner = `${indent}  `
    /** Formatted key/value lines. */
    const entries: string[] = []
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v === undefined) continue
      /** Identifier-safe or JSON-quoted key. */
      const key = /^[A-Za-z_$][\w$]*$/.test(k) ? k : JSON.stringify(k)
      entries.push(`${inner}${key}: ${literal(v, inner)}`)
    }
    return entries.length === 0 ? '{}' : `{\n${entries.join(',\n')}\n${indent}}`
  }
  return typeof value === 'string' ? `'${value.replace(/'/g, "\\'")}'` : JSON.stringify(value)
}

/** True when every node of an expression is a literal, object or array (no calls or identifiers). */
export function isPlain(node: any): boolean {
  if (
    node.type === 'Literal' ||
    node.type === 'StringLiteral' ||
    node.type === 'NumericLiteral' ||
    node.type === 'BooleanLiteral'
  ) {
    return true
  }
  if (node.type === 'ArrayExpression') {
    for (const element of node.elements) {
      if (!element || !isPlain(element)) return false
    }
    return true
  }
  if (node.type === 'ObjectExpression') {
    for (const prop of node.properties) {
      if (prop.type !== 'Property' || prop.computed || !isPlain(prop.value)) return false
    }
    return true
  }
  if (node.type === 'UnaryExpression' && node.operator === '-') return isPlain(node.argument)
  return false
}

/** Replaces the default export's config object with `next`; throws `CONFIG_NOT_LITERAL` when unsafe. */
export function rewriteConfig(file: string, next: Record<string, unknown>): void {
  writeFileSync(file, configRewriteText(file, readFileSync(file, 'utf8'), next))
}

/**
 * Text of module `source` (read from `file`) with its default export's config object replaced by
 * `next`. Throws `PARSE_FAILED` for a source that does not parse and `CONFIG_NOT_LITERAL` when the
 * config is not a plain literal.
 */
export function configRewriteText(
  file: string,
  source: string,
  next: Record<string, unknown>
): string {
  const { program, errors } = parseSync(file, source)
  if (errors.length > 0) {
    throw createHostError(
      HostErrorCode.PARSE_FAILED,
      hostErrorText.parseFailed(file, errors[0].message)
    )
  }
  /** Default export statement in the parsed AST. */
  const exp = (program as any).body.find((s: any) => s.type === 'ExportDefaultDeclaration')
  /** Call expression inside `export default defineXXX(...)`. */
  const call = exp?.declaration
  /** First argument passed to `defineXXX(...)`. */
  const arg = call?.type === 'CallExpression' ? call.arguments[0] : undefined
  if (!arg || arg.type !== 'ObjectExpression' || !isPlain(arg)) {
    throw createHostError(HostErrorCode.CONFIG_NOT_LITERAL, hostErrorText.configNotLiteral(file))
  }
  return source.slice(0, arg.start) + literal(next) + source.slice(arg.end)
}

/**
 * Creates a new store unit with an empty initial value (the material) and the given config, making
 * the `stores/` folder when the project has none yet.
 */
export function createStore(file: string, config: Record<string, unknown>): void {
  if (existsSync(file))
    throw createHostError(HostErrorCode.UNIT_EXISTS, hostErrorText.unitExists(file))
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(
    file,
    `import { defineStore } from '@migaia/part-host'\n\n/** Created in the editor. */\nexport default defineStore(${literal({ initial: 'initial', ...config })})\n\n/** Initial value (material): edit in the IDE. */\nexport const initial = {}\n`
  )
}
