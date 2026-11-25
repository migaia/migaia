import { describe, expect, it } from 'vitest'
import {
  AuditAction,
  AuditOutcome,
  auditTargets,
  type IAuditRecord,
  type IProvenance
} from '../src/index.ts'

describe('audit record', () => {
  it('extends outcomes and actions', () => {
    expect(Object.values(AuditOutcome)).toEqual(['ok', 'rejected', 'cancelled'])
    expect(Object.values(AuditAction)).toEqual(
      expect.arrayContaining(['command', 'prune', 'purge'])
    )
  })

  it('requires principal and authorKind and keeps tenant optional', () => {
    const account: IAuditRecord = {
      at: 't',
      principal: 'u1',
      actor: 'u1',
      authorKind: 'human',
      action: 'command',
      targets: [],
      outcome: 'ok'
    }
    expect(account.tenant).toBeUndefined()
    // @ts-expect-error principal is required
    const noPrincipal: IAuditRecord = {
      at: 't',
      actor: 'u',
      authorKind: 'human',
      action: 'command',
      targets: [],
      outcome: 'ok'
    }
    // @ts-expect-error authorKind is required
    const noKind: IAuditRecord = {
      at: 't',
      principal: 'u',
      actor: 'u',
      action: 'command',
      targets: [],
      outcome: 'ok'
    }
    // @ts-expect-error authorKind moved off provenance
    const provenance: IProvenance = { authorKind: 'agent' }
    expect([noPrincipal, noKind, provenance]).toHaveLength(3)
  })

  it('keeps auditTargets behaviour', () => {
    const before = {
      id: 'b',
      version: 1,
      root: { tag: 'box@1', id: 'r', facets: { props: { a: 1 } } }
    }
    const after = {
      id: 'b',
      version: 1,
      root: { tag: 'box@1', id: 'r', facets: { props: { a: 2 } } }
    }
    expect(auditTargets(before, after)).toEqual([{ address: 'r', facet: 'props' }])
  })
})
