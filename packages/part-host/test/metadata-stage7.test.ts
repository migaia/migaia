import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  createPartHost,
  definePartLibraryPlugin,
  extractRouteParams,
  queryImpact,
  queryNode,
  queryPart,
  queryTrace,
  resolveNodePartIds
} from '../src/sdk/index.ts'

/** Creates a standard library plugin set used across Stage 7 metadata tests. */
function makeStage7Plugins() {
  return [
    definePartLibraryPlugin({
      name: 'layout',
      definitions: [
        {
          id: 'layout:shell',
          kind: 'part',
          moduleSpecifier: '@migaia/part-layouts',
          config: {
            kind: 'part',
            library: 'layout',
            component: 'LayoutShell',
            container: true,
            props: {},
            events: []
          }
        },
        {
          id: 'layout:stack',
          kind: 'part',
          moduleSpecifier: '@migaia/part-layouts',
          config: {
            kind: 'part',
            library: 'layout',
            component: 'LayoutStack',
            container: true,
            props: { direction: { type: 'string', options: ['row', 'column'] }, gap: 'number' },
            events: []
          }
        }
      ]
    }),
    definePartLibraryPlugin({
      name: 'ui',
      definitions: [
        {
          id: 'shadcn:text',
          kind: 'part',
          moduleSpecifier: '@migaia/part-plugin-shadcn',
          config: {
            kind: 'part',
            library: 'shadcn',
            component: 'Text',
            props: { text: 'string', variant: 'string' },
            events: []
          }
        },
        {
          id: 'shadcn:button',
          kind: 'part',
          moduleSpecifier: '@migaia/part-plugin-shadcn',
          config: {
            kind: 'part',
            library: 'shadcn',
            component: 'Button',
            props: { label: 'string', disabled: 'boolean' },
            events: ['press']
          }
        },
        {
          id: 'shadcn:table',
          kind: 'part',
          moduleSpecifier: '@migaia/part-plugin-shadcn',
          config: {
            kind: 'part',
            library: 'shadcn',
            component: 'DataTable',
            props: { data: 'resource', rows: 'array' },
            events: []
          }
        },
        {
          id: 'shadcn:card-grid',
          kind: 'part',
          moduleSpecifier: '@migaia/part-plugin-shadcn',
          config: {
            kind: 'part',
            library: 'shadcn',
            component: 'CardGrid',
            props: { data: 'resource', columns: 'number' },
            events: []
          }
        }
      ]
    })
  ]
}

describe('@migaia/part-host Stage 7 metadata contracts (engines, dynamic routes, dynamicPart, dynamic layouts, forms)', () => {
  it('supports engines, parallel resource queries, dynamic routes ($route), dynamicPart, dynamic layouts, and forms cleanly', async () => {
    /** Temporary project workspace. */
    const root = mkdtempSync(join(tmpdir(), 'part-host-stage7-ok-'))
    /** PartHost with layout and UI definitions. */
    const host = await createPartHost({ plugins: makeStage7Plugins() })
    try {
      mkdirSync(join(root, 'stores'), { recursive: true })
      mkdirSync(join(root, 'resources'), { recursive: true })
      mkdirSync(join(root, 'effects'), { recursive: true })
      mkdirSync(join(root, 'forms'), { recursive: true })
      mkdirSync(join(root, 'pages'), { recursive: true })

      writeFileSync(
        join(root, 'part.project.json'),
        JSON.stringify({
          org: 'acme',
          project: 'console',
          engines: {
            router: 'tanstack',
            context: 'tanstack',
            store: 'zustand',
            resource: 'tanstack'
          }
        })
      )
      writeFileSync(
        join(root, 'stores/ui.ts'),
        `export const initial = { viewMode: 'table', layoutMode: 'grid', columns: 3, direction: 'row', gap: 12, side: 'left' }\nexport default defineStore({ initial: 'initial', engine: 'zustand' })\n`
      )
      writeFileSync(
        join(root, 'stores/session.ts'),
        `export const initial = { authed: true }\nexport default defineStore({ initial: 'initial', engine: 'jotai' })\n`
      )
      writeFileSync(
        join(root, 'resources/catalog.ts'),
        [
          `export async function listProjects() { return [] }`,
          `export async function getMetrics() { return {} }`,
          `export async function createProject() { return { ok: true } }`,
          `export default defineResource({`,
          `  engine: 'tanstack',`,
          `  operations: { listProjects: 'listProjects', getMetrics: 'getMetrics', createProject: 'createProject' },`,
          `  reads: ['listProjects', 'getMetrics'],`,
          `  queries: { dashboard: ['listProjects', 'getMetrics'] },`,
          `  invalidates: { createProject: ['listProjects'] }`,
          `})`
        ].join('\n')
      )
      writeFileSync(
        join(root, 'effects/auth-guard.ts'),
        `export function checkAuth(ctx: any) { return ctx.stores.session.get().authed }\nexport default defineEffect({ run: 'checkAuth', reads: ['session'] })\n`
      )
      writeFileSync(
        join(root, 'effects/switch-view.ts'),
        `export function switchView(ctx: any) { ctx.stores.ui.setField('viewMode', ctx.detail) }\nexport default defineEffect({ run: 'switchView', writes: ['ui'] })\n`
      )
      writeFileSync(
        join(root, 'effects/submit-project.ts'),
        `export function submitProject(ctx: any) { return ctx.resources.catalog.createProject(ctx.detail) }\nexport default defineEffect({ run: 'submitProject', resources: ['catalog'] })\n`
      )
      writeFileSync(
        join(root, 'forms/invite-form.ts'),
        `export default defineForm({ fields: [{ name: 'email', rules: { required: true, pattern: '@' } }] })\n`
      )

      writeFileSync(
        join(root, 'pages/tenant-shell.json'),
        JSON.stringify({
          id: 'tenant-shell',
          route: '/t/:tenant/w/:workspace',
          guard: 'auth-guard',
          root: {
            id: 'shell',
            part: 'layout:shell',
            bind: {
              layoutMode: { store: 'ui', select: 'layoutMode' },
              columns: { store: 'ui', select: 'columns' },
              direction: { store: 'ui', select: 'direction' },
              gap: { store: 'ui', select: 'gap' },
              side: { store: 'ui', select: 'side' }
            }
          }
        })
      )

      writeFileSync(
        join(root, 'pages/project-detail.json'),
        JSON.stringify({
          id: 'project-detail',
          route: '/p/:project',
          parent: 'tenant-shell',
          dynamic: true,
          root: {
            id: 'root',
            part: 'layout:stack',
            form: {
              id: 'create-project',
              onSubmit: 'submit-project',
              fields: [
                { name: 'name', rules: { required: 'Required', minLength: 3 } },
                { name: 'confirmName', rules: { matchField: 'name' } }
              ]
            },
            children: [
              {
                id: 'crumb',
                part: 'shadcn:text',
                bind: {
                  text: { $route: 'project' },
                  variant: { $route: 'tenant' }
                }
              },
              {
                id: 'toggle-btn',
                part: 'shadcn:button',
                props: { label: 'Toggle View' },
                on: { press: 'switch-view' }
              },
              {
                id: 'dynamic-view',
                dynamicPart: {
                  source: { store: 'ui', select: 'viewMode' },
                  map: { table: 'shadcn:table', cards: 'shadcn:card-grid' },
                  fallback: 'shadcn:table'
                },
                bind: {
                  data: { queries: 'catalog.dashboard' }
                }
              },
              {
                id: 'name-error',
                part: 'shadcn:text',
                bind: { text: { $error: 'name', form: 'create-project' } }
              },
              {
                id: 'submit-btn',
                part: 'shadcn:button',
                props: { label: 'Create' },
                bind: { disabled: { $valid: true, form: 'create-project' } }
              }
            ]
          }
        })
      )

      expect(extractRouteParams('/t/:tenant/w/:workspace/p/:project')).toEqual([
        'tenant',
        'workspace',
        'project'
      ])

      /** Scanned project. */
      const project = host.scan(root)
      expect(project.info.engines).toEqual({
        router: 'tanstack',
        context: 'tanstack',
        store: 'zustand',
        resource: 'tanstack'
      })

      /** Detail page dynamicPart node normalized with `part: 'dynamic'`. */
      const detailPage = project.pages.find((p) => p.id === 'project-detail')
      /** Dynamic switcher node. */
      const dynNode = detailPage?.root.children?.find((c) => c.id === 'dynamic-view')
      expect(dynNode?.part).toBe('dynamic')
      expect(resolveNodePartIds(dynNode!)).toEqual(['shadcn:table', 'shadcn:card-grid'])

      /** Capability graph & checks. */
      const graph = host.graph(project)
      expect(graph.problems).toEqual([])
      expect(host.check(project, graph)).toEqual([])

      // Soundness: BOTH mapped parts have `instance-of` edges from `node:project-detail/dynamic-view`
      expect(queryPart(graph, 'shadcn:table')?.instances.map((i) => i.key)).toContain(
        'node:project-detail/dynamic-view'
      )
      expect(queryPart(graph, 'shadcn:card-grid')?.instances.map((i) => i.key)).toContain(
        'node:project-detail/dynamic-view'
      )

      // Impact query on `shadcn:card-grid` finds the dynamic switcher node
      expect(queryImpact(graph, 'part:shadcn:card-grid')?.direct.map((d) => d.unit.key)).toContain(
        'node:project-detail/dynamic-view'
      )

      // Trace query from `toggle-btn.press` -> `store:ui` -> `dynamic-view` (via `dynamicPart.source`)
      const trace = queryTrace(graph, 'project-detail', 'toggle-btn', 'press')
      expect(trace?.affectedNodes.map((n) => n.node.key)).toContain(
        'node:project-detail/dynamic-view'
      )

      // queryNode reports all dynamicParts and queries read edge
      const dynNodeQuery = queryNode(graph, 'project-detail', 'dynamic-view')
      expect(dynNodeQuery?.dynamicParts?.map((p) => p.id).sort()).toEqual([
        'shadcn:card-grid',
        'shadcn:table'
      ])
      expect(dynNodeQuery?.reads.some((r) => r.target.key === 'resource:catalog')).toBe(true)
    } finally {
      await host.dispose()
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('catches unknown dynamicPart targets, undeclared $route params, invalid engines, bad queries, and misplaced $error/$valid', async () => {
    /** Temporary invalid project workspace. */
    const root = mkdtempSync(join(tmpdir(), 'part-host-stage7-bad-'))
    /** PartHost with layout and UI definitions. */
    const host = await createPartHost({ plugins: makeStage7Plugins() })
    try {
      mkdirSync(join(root, 'stores'), { recursive: true })
      mkdirSync(join(root, 'resources'), { recursive: true })
      mkdirSync(join(root, 'pages'), { recursive: true })

      writeFileSync(
        join(root, 'part.project.json'),
        JSON.stringify({
          org: 'acme',
          project: 'broken',
          engines: { router: 'bogus-router', store: 'bogus-store' }
        })
      )
      writeFileSync(
        join(root, 'stores/ui.ts'),
        `export const initial = { mode: 'a' }\nexport default defineStore({ initial: 'initial', engine: 'missingExportEngine' })\n`
      )
      writeFileSync(
        join(root, 'resources/api.ts'),
        [
          `export async function list() { return [] }`,
          `export default defineResource({`,
          `  operations: { list: 'list' },`,
          `  queries: { badGroup: ['list', 'nonexistentOp'] }`,
          `})`
        ].join('\n')
      )
      writeFileSync(
        join(root, 'pages/bad.json'),
        JSON.stringify({
          id: 'bad',
          route: '/t/:tenant',
          parent: 'missing-parent',
          guard: 'missing-guard',
          root: {
            id: 'root',
            part: 'layout:shell',
            children: [
              {
                id: 'bad-route-param',
                part: 'shadcn:text',
                bind: { text: { $route: 'unknownParam' } }
              },
              {
                id: 'bad-dynamic',
                part: 'dynamic',
                dynamicPart: {
                  source: { store: 'ui', select: 'mode' },
                  map: { a: 'shadcn:text', b: 'ghost:part' },
                  fallback: 'ghost:fallback'
                }
              },
              {
                id: 'orphan-error',
                part: 'shadcn:text',
                bind: { text: { $error: 'email' } }
              },
              {
                id: 'bad-query-ref',
                part: 'shadcn:table',
                bind: { data: { queries: 'api.missingGroup' } }
              }
            ]
          }
        })
      )

      /** Scanned project, graph, and static check findings. */
      const project = host.scan(root)
      const graph = host.graph(project)
      const findings = host.check(project, graph)

      expect(graph.problems.some((p) => p.includes('missingExportEngine'))).toBe(true)
      expect(graph.problems.some((p) => p.includes('nonexistentOp'))).toBe(true)
      expect(graph.problems.some((p) => p.includes('missing-parent'))).toBe(true)
      expect(graph.problems.some((p) => p.includes('missing-guard'))).toBe(true)
      expect(graph.problems.some((p) => p.includes('unknownParam'))).toBe(true)
      expect(graph.problems.some((p) => p.includes('ghost:part'))).toBe(true)
      expect(graph.problems.some((p) => p.includes('ghost:fallback'))).toBe(true)
      expect(graph.problems.some((p) => p.includes('$error'))).toBe(true)
      expect(graph.problems.some((p) => p.includes('missingGroup'))).toBe(true)

      expect(findings.some((f) => f.message.includes('bogus-router'))).toBe(true)
      expect(findings.some((f) => f.message.includes('bogus-store'))).toBe(true)
      expect(findings.some((f) => f.message.includes('ghost:part'))).toBe(true)
      expect(findings.some((f) => f.message.includes('unknownParam'))).toBe(true)
      expect(findings.some((f) => f.message.includes('$error'))).toBe(true)
    } finally {
      await host.dispose()
      rmSync(root, { recursive: true, force: true })
    }
  })
})
