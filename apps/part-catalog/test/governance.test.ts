import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { buildGraph, checkProject, scanProject } from '@migaia/part-host'
import { describe, expect, test } from 'bun:test'
import { GovernanceService } from '../src/governance.ts'
import { buildStarterTreeChanges } from '../src/project-starter.ts'
import { CatalogStore } from '../src/store.ts'

describe('GovernanceService persistence and project starter inheritance', () => {
  test('persists defineXXX assets in SQLite, ships versions, deletes, and materializes into starter project tree', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'part-catalog-gov-'))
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
      const shipped = await gov.ship(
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
})
