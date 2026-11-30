/**
 * Browser-safe `defineXXX(...)` TypeScript template generator and automatic metadata extractor
 * (`@migaia/part-host`). Extracts metadata directly from `export default defineXXX({ ... })` code
 * without `eval` or Node-only dependencies (CSP-safe).
 */

/** Mapping from canonical `defineXXX` helper names to governed Tianshu asset kinds. */
export const DEFINE_CALL_TO_KIND: Readonly<Record<string, string>> = {
  defineTheme: 'theme',
  defineModel: 'model',
  defineStore: 'store',
  defineDerive: 'derive',
  defineContext: 'context',
  defineResource: 'resource',
  defineEffect: 'effect',
  defineHook: 'hook',
  defineHelper: 'helper',
  definePart: 'part',
  defineLayout: 'layout',
  defineErrors: 'errors',
  defineMessages: 'messages'
}

/** Result of parsing a `defineXXX(...)` TypeScript source snippet into structured metadata. */
export type IExtractedDefineMetadata =
  | {
      readonly valid: true
      readonly defineCall: string
      readonly kind: string
      readonly exports: readonly string[]
      readonly metadata: Readonly<Record<string, unknown>>
    }
  | {
      readonly valid: false
      readonly error: string
    }

/** Converts a kebab-case slug into a PascalCase TypeScript identifier. */
function toPascalIdent(slug: string): string {
  const parts = slug
    .replace(/[^a-zA-Z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter((p) => p.length > 0)
  if (parts.length === 0) return 'Custom'
  return parts.map((p) => `${p.slice(0, 1).toUpperCase()}${p.slice(1)}`).join('')
}

/** Generates a canonical, ready-to-edit `defineXXX(...)` TypeScript template for `kind` and `id`. */
export function buildDefineTemplate(kind: string, id: string): string {
  const pascal = toPascalIdent(id || kind)
  if (kind === 'theme') {
    return `import { defineTheme } from '@migaia/part-host'

export default defineTheme({
  default: 'dark',
  system: true,
  tokens: {
    dark: { '--bg': 'oklch(0.20 0.02 262)', '--text': 'oklch(0.98 0.005 85)' },
    light: { '--bg': 'oklch(0.985 0.004 250)', '--text': 'oklch(0.20 0.02 262)' }
  }
})
`
  }
  if (kind === 'model') {
    return `import { defineModel } from '@migaia/part-host'

export default defineModel({
  fields: {
    name: { type: 'string', required: true },
    status: { type: 'string' }
  }
})
`
  }
  if (kind === 'store') {
    return `import { defineStore } from '@migaia/part-host'

export const initial${pascal} = {
  items: [],
  loading: false
}

export default defineStore({
  initial: 'initial${pascal}',
  scope: 'app'
})
`
  }
  if (kind === 'derive') {
    return `import { defineDerive } from '@migaia/part-host'

export function compute${pascal}(stores: Record<string, unknown>) {
  return stores
}

export default defineDerive({
  reads: ['session', 'ui'],
  compute: 'compute${pascal}'
})
`
  }
  if (kind === 'context') {
    return `import { defineContext } from '@migaia/part-host'

export default defineContext({
  fields: {
    activeTenant: { store: 'session', select: 'activeTenant' }
  }
})
`
  }
  if (kind === 'resource') {
    return `import { defineResource } from '@migaia/part-host'

export async function list${pascal}() {
  return []
}

export default defineResource({
  operations: { list: 'list${pascal}' },
  reads: ['list']
})
`
  }
  if (kind === 'effect') {
    return `import { defineEffect } from '@migaia/part-host'

export async function run${pascal}(ctx: unknown): Promise<void> {
  void ctx
}

export default defineEffect({
  run: 'run${pascal}',
  reads: [],
  writes: [],
  resources: []
})
`
  }
  if (kind === 'hook') {
    return `import { defineHook } from '@migaia/part-host'

export function use${pascal}() {
  return {}
}

export default defineHook({
  hook: 'use${pascal}'
})
`
  }
  if (kind === 'helper') {
    return `import { defineHelper } from '@migaia/part-host'

export function format${pascal}(value: string): string {
  return value.trim()
}

export default defineHelper({})
`
  }
  if (kind === 'part') {
    return `import { definePart, type IRootProps } from '@migaia/part-host'

export function ${pascal}Part(props: { readonly title?: string } & IRootProps) {
  return <div {...(props.attrs as object)}>{props.title}</div>
}

export default definePart({
  component: '${pascal}Part',
  props: { title: 'string' },
  events: ['press']
})
`
  }
  if (kind === 'layout') {
    return `import { defineLayout } from '@migaia/part-host'

export default defineLayout({
  slots: ['content'],
  className: '${id || 'custom-layout'}',
  root: {
    id: '${id || 'custom-layout'}-root',
    part: 'shadcn:stack',
    children: [{ slot: 'content' }]
  }
})
`
  }
  if (kind === 'errors') {
    return `import { defineErrors } from '@migaia/part-host'

export default defineErrors({
  source: '${id || 'custom.domain'}',
  codes: {
    INVALID_INPUT: 'Input payload is invalid'
  }
})
`
  }
  if (kind === 'messages') {
    return `import { defineMessages } from '@migaia/part-host'

export default defineMessages({
  defaultLocale: 'zh',
  locales: {
    zh: { title: '示例标题' },
    en: { title: 'Sample title' }
  }
})
`
  }
  return `import { defineHelper } from '@migaia/part-host'

export default defineHelper({
  kind: '${kind}',
  id: '${id || kind}'
})
`
}

/** Returns true when `ch` is ASCII whitespace. */
function isAsciiWhitespace(ch: string): boolean {
  return ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r'
}

/** Returns true when `ch` can start a JavaScript/TypeScript identifier. */
function isIdentStart(ch: string): boolean {
  const code = ch.charCodeAt(0)
  return (code >= 65 && code <= 90) || (code >= 97 && code <= 122) || code === 95 || code === 36
}

/** Returns true when `ch` can continue a JavaScript/TypeScript identifier. */
function isIdentContinue(ch: string): boolean {
  const code = ch.charCodeAt(0)
  return isIdentStart(ch) || (code >= 48 && code <= 57)
}

/** Advances past whitespace and `//` or `/* ... *\/` comments starting at `start` in O(k). */
function skipWsAndComments(source: string, start: number): number {
  let i = start
  while (i < source.length) {
    const ch = source[i]!
    if (isAsciiWhitespace(ch)) {
      i += 1
      continue
    }
    if (ch === '/' && source[i + 1] === '/') {
      i += 2
      while (i < source.length && source[i] !== '\n') i += 1
      continue
    }
    if (ch === '/' && source[i + 1] === '*') {
      i += 2
      while (i < source.length && !(source[i] === '*' && source[i + 1] === '/')) i += 1
      if (i < source.length) i += 2
      continue
    }
    break
  }
  return i
}

/**
 * Scans a single-quoted, double-quoted, or simple backtick string literal starting at `start` and
 * returns a strict JSON-encoded string token plus the index immediately after the closing quote.
 */
function scanStringToken(
  source: string,
  start: number
): { readonly token: string; readonly next: number } {
  /** Opening quote character (`'`, `"`, or `` ` ``). */
  const quote = source[start]!
  /** Accumulated JSON string characters. */
  const chars: string[] = ['"']
  let i = start + 1
  while (i < source.length) {
    const ch = source[i]!
    if (ch === '\\' && i + 1 < source.length) {
      const next = source[i + 1]!
      if (next === "'" || next === '`') {
        chars.push(next)
      } else if (
        next === '"' ||
        next === '\\' ||
        next === '/' ||
        next === 'b' ||
        next === 'f' ||
        next === 'n' ||
        next === 'r' ||
        next === 't' ||
        next === 'u'
      ) {
        chars.push(`\\${next}`)
      } else {
        chars.push(next)
      }
      i += 2
      continue
    }
    if (ch === quote) {
      i += 1
      break
    }
    if (ch === '"') chars.push('\\"')
    else if (ch === '\n') chars.push('\\n')
    else if (ch === '\r') chars.push('\\r')
    else if (ch === '\t') chars.push('\\t')
    else chars.push(ch)
    i += 1
  }
  chars.push('"')
  return { token: chars.join(''), next: i }
}

/** Finds the balanced `{ ... }` object slice starting at `openBraceIdx` in O(n), skipping comments. */
function sliceBalancedObject(code: string, openBraceIdx: number): string | undefined {
  let depth = 0
  let quote: string | null = null
  let escaped = false
  let i = openBraceIdx
  while (i < code.length) {
    const ch = code[i]!
    if (quote !== null) {
      if (escaped) {
        escaped = false
      } else if (ch === '\\') {
        escaped = true
      } else if (ch === quote) {
        quote = null
      }
      i += 1
      continue
    }
    if (ch === '/' && code[i + 1] === '/') {
      i += 2
      while (i < code.length && code[i] !== '\n') i += 1
      continue
    }
    if (ch === '/' && code[i + 1] === '*') {
      i += 2
      while (i < code.length && !(code[i] === '*' && code[i + 1] === '/')) i += 1
      if (i < code.length) i += 2
      continue
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      quote = ch
      i += 1
      continue
    }
    if (ch === '{') {
      depth += 1
    } else if (ch === '}') {
      depth -= 1
      if (depth === 0) return code.slice(openBraceIdx, i + 1)
    }
    i += 1
  }
  return undefined
}

/**
 * Converts a TypeScript object literal (comments, single/backtick quotes, unquoted keys, trailing
 * commas) into strict JSON in a single O(n) pass without mutating string contents.
 */
function objectLiteralToJson(literal: string): string {
  /** Emitted strict JSON chunks. */
  const out: string[] = []
  /** Most recent significant non-whitespace/non-comment punctuation token. */
  let lastSig = ''
  let i = 0
  while (i < literal.length) {
    const ch = literal[i]!
    if (
      isAsciiWhitespace(ch) ||
      (ch === '/' && (literal[i + 1] === '/' || literal[i + 1] === '*'))
    ) {
      i = skipWsAndComments(literal, i)
      continue
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      const scanned = scanStringToken(literal, i)
      out.push(scanned.token)
      lastSig = '"'
      i = scanned.next
      continue
    }
    if (ch === ',') {
      const next = skipWsAndComments(literal, i + 1)
      if (next < literal.length && (literal[next] === '}' || literal[next] === ']')) {
        i = next
        continue
      }
      out.push(',')
      lastSig = ','
      i = next
      continue
    }
    if (isIdentStart(ch) && (lastSig === '{' || lastSig === ',')) {
      let end = i + 1
      while (end < literal.length && isIdentContinue(literal[end]!)) end += 1
      const afterIdent = skipWsAndComments(literal, end)
      if (afterIdent < literal.length && literal[afterIdent] === ':') {
        out.push(`"${literal.slice(i, end)}"`)
      } else {
        out.push(literal.slice(i, end))
      }
      lastSig = 'id'
      i = afterIdent
      continue
    }
    out.push(ch)
    lastSig = ch
    i += 1
  }
  return out.join('')
}

/**
 * Extracts structured metadata and exported symbols from a `defineXXX(...)` TypeScript source
 * snippet without using `eval` (CSP-safe for both browser and Node/Bun).
 */
export function extractDefineMetadata(code: string): IExtractedDefineMetadata {
  const match = /export\s+default\s+(define[A-Z][a-zA-Z0-9]*)\s*\(\s*\{/.exec(code)
  if (match === null) {
    return {
      valid: false,
      error:
        'Code must include `export default defineXXX({ ... })` (e.g. defineEffect, defineStore, defineTheme)'
    }
  }
  const defineCall = match[1] ?? ''
  const kind = DEFINE_CALL_TO_KIND[defineCall]
  if (kind === undefined) {
    return {
      valid: false,
      error: `Unsupported define helper "${defineCall}". Expected one of: ${Object.keys(DEFINE_CALL_TO_KIND).join(', ')}`
    }
  }
  const braceIdx = match.index + match[0].length - 1
  const objSlice = sliceBalancedObject(code, braceIdx)
  if (objSlice === undefined) {
    return {
      valid: false,
      error: `Unclosed object literal inside ${defineCall}({ ... })`
    }
  }

  let parsed: Record<string, unknown>
  try {
    parsed = JSON.parse(objectLiteralToJson(objSlice)) as Record<string, unknown>
  } catch (err) {
    return {
      valid: false,
      error: `Could not extract static metadata from ${defineCall}({ ... }): ${err instanceof Error ? err.message : String(err)}`
    }
  }

  const exports: string[] = []
  const exportRegex =
    /export\s+(?:async\s+)?(?:function|const|let|class)\s+([a-zA-Z_$][a-zA-Z0-9_$]*)/g
  let expMatch = exportRegex.exec(code)
  while (expMatch !== null) {
    if (expMatch[1] !== undefined) exports.push(expMatch[1])
    expMatch = exportRegex.exec(code)
  }

  return {
    valid: true,
    defineCall,
    kind,
    exports,
    metadata: { kind, ...parsed }
  }
}
