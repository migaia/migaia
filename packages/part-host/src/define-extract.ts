/**
 * Canonical `defineXXX(...)` TypeScript template generator and kind mapping (`@migaia/part-host`).
 * Static metadata extraction runs strictly through `oxc-parser` (`extractDefineMetadataWithOxc` in
 * `static-read.ts`).
 */

/** Mapping from canonical `defineXXX` helper names to governed Tianshu asset kinds. */
export const DEFINE_CALL_TO_KIND: Readonly<Record<string, string>> = {
  defineTheme: 'theme',
  defineStyle: 'style',
  defineRules: 'rules',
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
  defineMessages: 'messages',
  defineFlow: 'flow'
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
  reads: [],
  compute: 'compute${pascal}'
})
`
  }
  if (kind === 'context') {
    return `import { defineContext } from '@migaia/part-host'

export default defineContext({
  fields: {}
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
  if (kind === 'style') {
    return `import { defineStyle } from '@migaia/part-host'

export default defineStyle({
  title: { zh: '卡片', en: 'Card' },
  rules: {
    '.ts-card': { 'border-radius': 'var(--r-panel)' }
  }
})
`
  }
  if (kind === 'rules') {
    return `import { defineRules } from '@migaia/part-host'

export default defineRules({
  title: { zh: '保留期限', en: 'Retention' },
  rules: {
    days: { title: { zh: '保留天数', en: 'Days kept' }, value: 30, min: 1, max: 365, unit: 'day' }
  }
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
  if (kind === 'flow') {
    return `import { defineFlow } from '@migaia/part-host'

export default defineFlow({
  start: 'start',
  steps: {
    start: { next: [{ to: 'done' }] },
    done: {}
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
