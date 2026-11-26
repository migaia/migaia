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
      `import { definePart } from '@migaia/part-host'\nexport default definePart({\n  component: 'HeroCard',\n  props: { title: 'string', count: 'number' },\n  events: ['refresh'],\n  eventPayloads: { refresh: 'item-query' }\n})\nexport function HeroCard() { return null }\n`
    ),
    treeFile(
      'themes/tianshu.ts',
      `import { defineTheme } from '@migaia/part-host'\nexport default defineTheme({\n  modes: {\n    dark: { background: 'oklch(0.165 0.018 262)', primary: 'oklch(0.83 0.12 85)' },\n    light: { background: 'oklch(0.985 0.004 250)', primary: 'oklch(0.55 0.12 85)' }\n  }\n})\n`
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
            bind: { count: { store: 'workspace-items', field: 'count' } },
            on: { refresh: { steps: [{ effect: 'refresh-items' }] } }
          }
        },
        null,
        2
      )}\n`
    )
  ]
}
