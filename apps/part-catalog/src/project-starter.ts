/**
 * Initial starter project source tree seeded by `org.createProject` when a `preset` is selected.
 *
 * Emits a valid, zero-problem Tianshu project (models, store, resource, effect, part, page, theme)
 * so the server-side cached project map and isolated build pipeline work immediately on a fresh
 * project without manual seeding.
 */
import type { IProjectRef } from './project-core.ts'
import type { ITreeChangeInput } from './project-tree/index.ts'

/** Shared UTF-8 encoder for starter tree file bytes. */
const ENCODER = new TextEncoder()

/** Encodes a UTF-8 file entry for `ProjectTreeStore.putTree`. */
function treeFile(path: string, content: string): ITreeChangeInput {
  return { path, bytes: ENCODER.encode(content) }
}

/** Builds a valid starter Tianshu project tree for `ref` using `title` and `preset`. */
export function buildStarterTreeChanges(
  ref: IProjectRef,
  title: string,
  preset: string
): readonly ITreeChangeInput[] {
  return [
    treeFile(
      'part.project.json',
      `${JSON.stringify({ org: ref.tenant, project: ref.project, title, preset }, null, 2)}\n`
    ),
    treeFile(
      'models/item-query.ts',
      `import { defineModel } from '@migaia/part-host'\nexport default defineModel({ fields: { search: { type: 'string' }, limit: { type: 'number' } } })\n`
    ),
    treeFile(
      'models/item-list.ts',
      `import { defineModel } from '@migaia/part-host'\nexport default defineModel({ fields: { items: { type: 'array' }, total: { type: 'number' } } })\n`
    ),
    treeFile(
      'stores/workspace-items.ts',
      `import { defineStore } from '@migaia/part-host'\nexport default defineStore({ initial: 'initialWorkspaceItems', fields: { search: 'string', count: 'number' } })\nexport const initialWorkspaceItems = { search: '', count: 0 }\n`
    ),
    treeFile(
      'resources/items-api.ts',
      `import { defineResource } from '@migaia/part-host'\nexport async function listItems() { return { items: [], total: 0 } }\nexport default defineResource({\n  operations: { list: 'listItems' },\n  reads: ['list'],\n  io: { list: { input: 'item-query', output: 'item-list' } }\n})\n`
    ),
    treeFile(
      'effects/refresh-items.ts',
      `import { defineEffect } from '@migaia/part-host'\nexport async function runRefresh(ctx: any) {\n  const res = await ctx.resources['items-api'].list({ search: ctx.stores['workspace-items'].get().search })\n  ctx.stores['workspace-items'].set({ ...ctx.stores['workspace-items'].get(), count: res.total })\n  return res\n}\nexport default defineEffect({\n  run: 'runRefresh',\n  input: 'item-query',\n  result: 'item-list',\n  reads: ['workspace-items'],\n  writes: ['workspace-items'],\n  resources: ['items-api']\n})\n`
    ),
    treeFile(
      'parts/hero-card/index.tsx',
      [
        "import { definePart } from '@migaia/part-host'",
        'export default definePart({',
        "  component: 'HeroCard',",
        "  props: { title: 'string', count: 'number' },",
        "  events: ['refresh'],",
        "  eventPayloads: { refresh: 'item-query' }",
        '})',
        'export function HeroCard(props: { title?: string; count?: number; onRefresh?: (detail: { search: string; limit: number }) => void }) {',
        '  return (',
        '    <section style={{ padding: 24, borderRadius: 10, background: "var(--surface)", border: "1px solid var(--line-soft)", color: "var(--text)" }}>',
        '      <h1 style={{ margin: "0 0 8px", fontSize: 22, fontWeight: 600 }}>{props.title}</h1>',
        '      <p style={{ margin: "0 0 16px", fontSize: 14, color: "var(--text-2)" }}>{String(props.count ?? 0)}</p>',
        '      <button type="button" onClick={() => props.onRefresh?.({ search: "", limit: 20 })} style={{ height: 36, padding: "0 14px", borderRadius: 6, background: "var(--accent)", color: "var(--accent-ink)", border: "none", fontWeight: 500, cursor: "pointer" }}>Refresh</button>',
        '    </section>',
        '  )',
        '}',
        ''
      ].join('\n')
    ),
    treeFile(
      'themes/tianshu.ts',
      [
        "import { defineTheme } from '@migaia/part-host'",
        'export default defineTheme({',
        "  default: 'dark',",
        '  system: true,',
        '  tokens: {',
        '    dark: {',
        "      '--bg': 'oklch(0.165 0.018 262)',",
        "      '--surface': 'oklch(0.205 0.02 262)',",
        "      '--line-soft': 'oklch(0.26 0.018 262)',",
        "      '--text': 'oklch(0.95 0.008 85)',",
        "      '--text-2': 'oklch(0.76 0.012 262)',",
        "      '--accent': 'oklch(0.83 0.12 85)',",
        "      '--accent-ink': 'oklch(0.22 0.03 85)'",
        '    },',
        '    light: {',
        "      '--bg': 'oklch(0.985 0.004 250)',",
        "      '--surface': 'oklch(1 0 0)',",
        "      '--line-soft': 'oklch(0.92 0.008 255)',",
        "      '--text': 'oklch(0.20 0.02 262)',",
        "      '--text-2': 'oklch(0.42 0.02 262)',",
        "      '--accent': 'oklch(0.66 0.13 75)',",
        "      '--accent-ink': 'oklch(0.99 0.01 85)'",
        '    }',
        '  }',
        '})',
        ''
      ].join('\n')
    ),
    treeFile(
      'pages/home.json',
      `${JSON.stringify(
        {
          id: 'home',
          route: '/',
          root: {
            id: 'hero-1',
            part: 'hero-card',
            props: { title },
            bind: { count: { store: 'workspace-items', select: 'count' } },
            on: { refresh: { steps: [{ effect: 'refresh-items' }] } }
          }
        },
        null,
        2
      )}\n`
    )
  ]
}
