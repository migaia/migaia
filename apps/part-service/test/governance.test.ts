import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { buildGraph, checkProject, scanProject } from '@migaia/part-host'
import { describe, expect, test } from 'vitest'
import { GovernanceService, projectPathForAsset } from '../src/governance.ts'
import { buildStarterTreeChanges } from '../src/project-starter.ts'
import { CatalogStore } from '../src/store.ts'
import { StoreKey } from '../src/text.ts'
import { IdentityHeader } from '../src/text.ts'
import { Harness, key } from './identity/harness.ts'

describe('GovernanceService persistence and project starter inheritance', () => {
  test('persists defineXXX assets in SQLite, ships versions, deletes, and materializes into starter project tree', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'part-service-gov-'))
    const store = await CatalogStore.open(join(dir, 'catalog.db'))
    const gov = new GovernanceService()
    try {
      const modelSource = [
        "import { defineModel } from '@migaia/part-host'",
        '',
        'export default defineModel({',
        "  fields: { orderId: { type: 'string' }, totalCents: { type: 'number' } }",
        '})'
      ].join('\n')

      // Rejects invalid non-defineXXX source
      await expect(
        gov.upsert(
          store.kv,
          'acme',
          { id: 'bad-asset', scope: 'org', name: 'Bad', source: '{ "not": "define" }' },
          'user:1',
          '2026-11-27T00:00:00Z'
        )
      ).rejects.toThrow()

      // Persists Org model asset
      const saved = await gov.upsert(
        store.kv,
        'acme',
        { id: 'order-summary', scope: 'org', name: 'Order Summary', source: modelSource },
        'user:1',
        '2026-11-27T00:00:00Z'
      )
      expect(saved.kind).toBe('model')
      expect(saved.defineCall).toBe('defineModel')
      expect(saved.digest.startsWith('sha256:')).toBe(true)

      // Ships minor version to prod
      const { asset: shipped } = await gov.ship(
        store.kv,
        'acme',
        { id: 'order-summary', kind: 'model', scope: 'org', bump: 'minor', channel: 'prod' },
        'user:1',
        '2026-11-27T00:01:00Z'
      )
      expect(shipped.version).toBe('0.2.0')
      expect(shipped.channel).toBe('prod')

      // Listed back from SQLite
      const listed = await gov.list(store.kv, 'acme')
      expect(listed).toHaveLength(1)
      expect(listed[0]?.version).toBe('0.2.0')

      // Resolve into starter project tree and verify part-host scanProject + buildGraph + checkProject
      const inherited = await gov.resolveProjectFiles(store.kv, 'acme', 'ws-main', 'orders-app')
      expect(inherited.map((f) => f.path)).toEqual(['models/order-summary.ts'])

      const changes = buildStarterTreeChanges(
        { tenant: 'acme', workspace: 'ws-main', project: 'orders-app' },
        'Orders App',
        'tianshu-web',
        inherited
      )
      const paths = changes.map((c) => c.path)
      expect(paths).toContain('package.json')
      expect(paths).toContain('themes/token.css')
      expect(paths).toContain('themes/root.css')
      expect(paths).toContain('models/order-summary.ts')

      const projDir = join(dir, 'materialized')
      for (const change of changes) {
        const target = join(projDir, change.path)
        mkdirSync(dirname(target), { recursive: true })
        writeFileSync(target, change.bytes)
      }
      const scanned = await scanProject(projDir)
      const graph = buildGraph(scanned)
      const findings = checkProject(scanned).filter((f) => f.level === 'error')
      expect(graph.problems).toEqual([])
      expect(findings).toEqual([])
      expect(scanned.units.has('model:order-summary')).toBe(true)

      // Delete removes from SQLite
      const del = await gov.remove(store.kv, 'acme', {
        id: 'order-summary',
        kind: 'model',
        scope: 'org'
      })
      expect(del.removed).toBe(true)
      expect(await gov.list(store.kv, 'acme')).toHaveLength(0)
    } finally {
      await store.close()
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('rejects missing workspace/project qualifiers and isolates workspace/project assets strictly', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'part-service-gov-scope-'))
    const store = await CatalogStore.open(join(dir, 'catalog.db'))
    const gov = new GovernanceService()
    const modelSource = [
      "import { defineModel } from '@migaia/part-host'",
      'export default defineModel({ fields: { id: { type: "string" } } })'
    ].join('\n')
    try {
      await store.kv.put(StoreKey.tenant.workspace('acme', 'ws-a'), { id: 'ws-a', title: 'A' })
      // Missing workspace on workspace-scoped upsert/ship/remove is rejected with 422
      await expect(
        gov.upsert(
          store.kv,
          'acme',
          { id: 'ws-m', scope: 'workspace', name: 'WS', source: modelSource },
          'user:1',
          '2026-11-29T00:00:00Z'
        )
      ).rejects.toThrow()
      await expect(
        gov.ship(
          store.kv,
          'acme',
          { id: 'ws-m', kind: 'model', scope: 'workspace', bump: 'patch', channel: 'prod' },
          'user:1',
          '2026-11-29T00:00:00Z'
        )
      ).rejects.toThrow()
      await expect(
        gov.remove(store.kv, 'acme', { id: 'ws-m', kind: 'model', scope: 'workspace' })
      ).rejects.toThrow()

      // Missing workspace or project on project-scoped upsert/ship/remove is rejected
      await expect(
        gov.upsert(
          store.kv,
          'acme',
          { id: 'p-m', scope: 'project', workspace: 'ws-a', name: 'P', source: modelSource },
          'user:1',
          '2026-11-29T00:00:00Z'
        )
      ).rejects.toThrow()
      await expect(
        gov.ship(
          store.kv,
          'acme',
          {
            id: 'p-m',
            kind: 'model',
            scope: 'project',
            workspace: 'ws-a',
            bump: 'patch',
            channel: 'prod'
          },
          'user:1',
          '2026-11-29T00:00:00Z'
        )
      ).rejects.toThrow()
      await expect(
        gov.remove(store.kv, 'acme', {
          id: 'p-m',
          kind: 'model',
          scope: 'project',
          workspace: 'ws-a'
        })
      ).rejects.toThrow()

      // Persist valid org, workspace-a, and project-a1 assets
      await gov.upsert(
        store.kv,
        'acme',
        { id: 'org-only', scope: 'org', name: 'Org', source: modelSource },
        'user:1',
        '2026-11-29T00:00:00Z'
      )
      await gov.upsert(
        store.kv,
        'acme',
        {
          id: 'ws-a-only',
          scope: 'workspace',
          workspace: 'ws-a',
          name: 'WS A',
          source: modelSource
        },
        'user:1',
        '2026-11-29T00:00:00Z'
      )
      await gov.upsert(
        store.kv,
        'acme',
        {
          id: 'proj-a1-only',
          scope: 'project',
          workspace: 'ws-a',
          project: 'p-1',
          name: 'Proj A1',
          source: modelSource
        },
        'user:1',
        '2026-11-29T00:00:00Z'
      )

      // Strict resolution: ws-a/p-1 gets all 3; ws-a/p-2 gets org + ws-a only; ws-b/p-1 gets org only
      const a1 = (await gov.resolveProjectFiles(store.kv, 'acme', 'ws-a', 'p-1')).map((f) => f.path)
      const a2 = (await gov.resolveProjectFiles(store.kv, 'acme', 'ws-a', 'p-2')).map((f) => f.path)
      const b1 = (await gov.resolveProjectFiles(store.kv, 'acme', 'ws-b', 'p-1')).map((f) => f.path)
      expect(a1).toContain('models/org-only.ts')
      expect(a1).toContain('models/ws-a-only.ts')
      expect(a1).toContain('models/proj-a1-only.ts')
      expect(a2).toContain('models/org-only.ts')
      expect(a2).toContain('models/ws-a-only.ts')
      expect(a2).not.toContain('models/proj-a1-only.ts')
      expect(b1).toEqual(['models/org-only.ts'])
    } finally {
      await store.close()
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('governance.upsert accepts batch { items: [...] } across org, workspace, and project scopes in a single request', async () => {
    /** In-process catalog harness. */
    const h = await Harness.open({ catalogFacts: true })
    try {
      /** Owner signup response. */
      const signup = await h.call(
        'auth.signup',
        {
          email: 'batch-owner@acme.test',
          displayName: 'Batch Owner',
          password: 'strong-password-1234'
        },
        {}
      )
      expect(signup.status).toBe(200)
      /** Owner session token. */
      const session = signup.headers.get(IdentityHeader.sessionSet)!
      /** Authenticated identity snapshot. */
      const me = await h.call('auth.me', {}, { session })
      /** Tenant slug. */
      const tenant = (
        me.body as { readonly output: { readonly tenants: readonly { readonly id: string }[] } }
      ).output.tenants[0]!.id
      /** Workspace creation response. */
      const wsRes = await h.call(
        'org.createWorkspace',
        { idempotencyKey: key(), id: 'ws-batch', title: 'Batch Workspace' },
        { session, tenant }
      )
      expect(wsRes.status).toBe(200)
      /** Project creation response. */
      const projRes = await h.call(
        'org.createProject',
        { idempotencyKey: key(), id: 'proj-batch', title: 'Batch Project', preset: 'tianshu-web' },
        { session, tenant, workspace: 'ws-batch' }
      )
      expect(projRes.status).toBe(200)

      /** Valid defineModel source reused across batch items. */
      const modelSource = [
        "import { defineModel } from '@migaia/part-host'",
        'export default defineModel({ fields: { id: { type: "string" } } })'
      ].join('\n')

      /** 70 items spanning org, workspace, and project scopes (exceeds 60/min single-call limit). */
      const batchItems: Record<string, unknown>[] = []
      for (let i = 0; i < 70; i += 1) {
        if (i < 10) {
          batchItems.push({
            id: `org-m-${i}`,
            scope: 'org',
            name: `Org Model ${i}`,
            source: modelSource
          })
        } else if (i < 30) {
          batchItems.push({
            id: `ws-m-${i}`,
            scope: 'workspace',
            workspace: 'ws-batch',
            name: `WS Model ${i}`,
            source: modelSource
          })
        } else {
          batchItems.push({
            id: `proj-m-${i}`,
            scope: 'project',
            workspace: 'ws-batch',
            project: 'proj-batch',
            name: `Proj Model ${i}`,
            source: modelSource
          })
        }
      }

      /** Batch upsert response. */
      const batchRes = await h.request(
        'POST',
        `/t/${tenant}/cmd/governance.upsert`,
        { input: { items: batchItems } },
        { session }
      )
      expect(batchRes.status).toBe(200)
      /** Parsed batch response body. */
      const body = batchRes.body as {
        readonly count: number
        readonly items: readonly { readonly id: string; readonly scope: string }[]
        readonly output: { readonly count: number; readonly items: readonly unknown[] }
      }
      expect(body.count).toBe(70)
      expect(body.items).toHaveLength(70)
      expect(body.output.count).toBe(70)
      expect(body.output.items).toHaveLength(70)

      /** List all persisted governance assets to verify persistence. */
      const listRes = await h.request('POST', `/t/${tenant}/cmd/governance.list`, {}, { session })
      expect(listRes.status).toBe(200)
      /** Listed items. */
      const listed = (listRes.body as { readonly items: readonly unknown[] }).items
      expect(listed).toHaveLength(70)

      // Platform scope listing includes read-only integration plugins, preset, and theme
      const platRes = await h.request(
        'POST',
        `/t/${tenant}/cmd/governance.list`,
        { input: { includePlatform: true } },
        { session }
      )
      expect(platRes.status).toBe(200)
      const platItems = (
        platRes.body as {
          readonly items: readonly {
            readonly scope: string
            readonly kind: string
            readonly readOnly?: boolean
          }[]
        }
      ).items
      expect(
        platItems.some(
          (item) => item.scope === 'platform' && item.kind === 'plugin' && item.readOnly === true
        )
      ).toBe(true)
      expect(platItems.some((item) => item.scope === 'platform' && item.kind === 'preset')).toBe(
        true
      )
      expect(platItems.some((item) => item.scope === 'platform' && item.kind === 'theme')).toBe(
        true
      )

      // All 6 remaining kinds + *.api.json materialize to canonical project paths
      expect(projectPathForAsset('page', 'home')).toBe('pages/home.json')
      expect(projectPathForAsset('fragment', 'nav')).toBe('fragments/nav.json')
      expect(projectPathForAsset('preset', 'web')).toBe('presets/web.json')
      expect(projectPathForAsset('asset', 'logo')).toBe('assets/logo.json')
      expect(projectPathForAsset('plugin', 'shadcn')).toBe('plugins/shadcn.json')
      expect(projectPathForAsset('policy', 'sec')).toBe('policies/sec.json')
      expect(projectPathForAsset('resource', 'orders', '{"endpoints":[]}')).toBe(
        'resources/orders.api.json'
      )

      // Org summary returns real workspace/project counts, pending upgrades, and 19-kind matrix
      const sumRes = await h.request(
        'POST',
        `/t/${tenant}/cmd/governance.orgSummary`,
        {},
        { session }
      )
      expect(sumRes.status).toBe(200)
      const summary = sumRes.body as {
        readonly workspacesCount: number
        readonly projectsCount: number
        readonly pendingUpgrades: number
        readonly projectsBehindUpstream: number
        readonly matrix: readonly {
          readonly kind: string
          readonly orgCount: number
          readonly wsOverrideCount: number
          readonly projOverrideCount: number
        }[]
      }
      expect(summary.workspacesCount).toBe(1)
      expect(summary.projectsCount).toBe(1)
      expect(summary.pendingUpgrades).toBe(10)
      expect(summary.projectsBehindUpstream).toBe(1)
      expect(summary.matrix).toHaveLength(19)
      const modelRow = summary.matrix.find((r) => r.kind === 'model')
      expect(modelRow?.orgCount).toBe(10)
      expect(modelRow?.wsOverrideCount).toBe(20)
      expect(modelRow?.projOverrideCount).toBe(40)
    } finally {
      await h.close()
    }
  })
})
