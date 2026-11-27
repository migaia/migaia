/**
 * Browser-safe `defineXXX(...)` TypeScript template generator and automatic metadata extractor
 * (`@migaia/part-host`). Extracts metadata directly from `export default defineXXX({ ... })` code
 * without `eval` or Node-only dependencies (CSP-safe).
 */

/** Mapping from canonical `defineXXX` helper names to governed Tianshu asset kinds. */
const DEFINE_CALL_TO_KIND: Readonly<Record<string, string>> = {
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
  reads: ['session'],
  writes: ['ui'],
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

/** Finds the balanced `{ ... }` object slice starting at `openBraceIdx` in O(n). */
function sliceBalancedObject(code: string, openBraceIdx: number): string | undefined {
  let depth = 0
  let quote: string | null = null
  let escaped = false
  for (let i = openBraceIdx; i < code.length; i += 1) {
    const ch = code[i]
    if (quote !== null) {
      if (escaped) {
        escaped = false
      } else if (ch === '\\') {
        escaped = true
      } else if (ch === quote) {
        quote = null
      }
      continue
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      quote = ch
      continue
    }
    if (ch === '{') depth += 1
    else if (ch === '}') {
      depth -= 1
      if (depth === 0) return code.slice(openBraceIdx, i + 1)
    }
  }
  return undefined
}

/**
 * Converts a TypeScript object literal (single quotes, unquoted keys, trailing commas) into strict
 * JSON.
 */
function objectLiteralToJson(literal: string): string {
  const out: string[] = []
  let i = 0
  while (i < literal.length) {
    const ch = literal[i]!
    if (ch === "'" || ch === '"') {
      const q = ch
      let str = '"'
      i += 1
      while (i < literal.length) {
        const c = literal[i]!
        if (c === '\\' && i + 1 < literal.length) {
          const next = literal[i + 1]!
          str += next === "'" ? "'" : `\\${next}`
          i += 2
          continue
        }
        if (c === q) {
          i += 1
          break
        }
        str += c === '"' ? '\\"' : c
        i += 1
      }
      str += '"'
      out.push(str)
      continue
    }
    if (ch === '/' && literal[i + 1] === '/') {
      while (i < literal.length && literal[i] !== '\n') i += 1
      continue
    }
    if (ch === '/' && literal[i + 1] === '*') {
      i += 2
      while (i < literal.length && !(literal[i] === '*' && literal[i + 1] === '/')) i += 1
      i += 2
      continue
    }
    out.push(ch)
    i += 1
  }
  return out
    .join('')
    .replace(/([{,]\s*)([a-zA-Z_$][a-zA-Z0-9_$-]*)(\s*:)/g, '$1"$2"$3')
    .replace(/,\s*([}\]])/g, '$1')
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
