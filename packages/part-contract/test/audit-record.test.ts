import { describe, expect, it } from 'vitest'
import { AuditAction, AuditCredential, AuditOutcome, type IAuditRecord } from '../src/index.ts'

describe('Audit record contract', () => {
  it('supports account, project, and delivery audit records with required authorKind', () => {
    /** Account-level audit record. */
    const account: IAuditRecord = {
      at: '2026-11-26T00:00:00Z',
      principal: 'u1',
      actor: 'alice',
      authorKind: 'human',
      action: AuditAction.command,
      command: 'org.createTenant',
      targets: [],
      outcome: AuditOutcome.ok,
      credential: AuditCredential.session
    }
    /** Project delivery audit record. */
    const delivery: IAuditRecord = {
      at: '2026-11-26T00:01:00Z',
      tenant: 'acme',
      workspace: 'shop',
      project: 'admin',
      principal: 'pat-1',
      actor: 'ci-bot',
      authorKind: 'agent',
      action: AuditAction.publish,
      targets: [{ file: 'pages/home.json', env: 'dev' }],
      outcome: AuditOutcome.ok,
      credential: AuditCredential['personal-token']
    }
    expect(account.authorKind).toBe('human')
    expect(delivery.targets[0]?.file).toBe('pages/home.json')
  })
})
