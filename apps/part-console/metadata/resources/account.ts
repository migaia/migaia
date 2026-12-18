/** The signed-in user: who they are, where they are signed in, their tokens and the test mailbox. */
import { defineResource } from '@migaia/part-host'
import { readLastTenant } from '../helpers/nav.ts'
import { listInTenant, unwrapArrayField } from '../helpers/request-list.ts'
import { postCommand } from '../helpers/request-send.ts'

/** Reads authenticated user and tenant bindings (`auth.me`). */
export function fetchMe(): Promise<unknown> {
  return postCommand('/api/cmd/auth.me', {})
}

/** Lists dev outbox emails (`dev.outbox`). */
export async function fetchOutbox(): Promise<readonly unknown[]> {
  return unwrapArrayField(await postCommand('/api/cmd/dev.outbox', {}), 'items')
}

/** Whether the browser is on the profile page, the only page that shows account sessions and tokens. */
function onProfilePage(): boolean {
  return typeof globalThis.location === 'object' && globalThis.location.pathname === '/me'
}

/** Lists the signed-in user's live sessions (`auth.listSessions`); empty off the profile page. */
export async function fetchSessions(): Promise<readonly unknown[]> {
  if (!onProfilePage()) return []
  return unwrapArrayField(await postCommand('/api/cmd/auth.listSessions', {}), 'items')
}

/**
 * Lists the signed-in user's personal tokens in the organization the profile page issues them in
 * (`auth.listPersonalTokens`); empty off the profile page or without an organization.
 */
export async function fetchPersonalTokens(): Promise<readonly unknown[]> {
  /** Organization the tokens belong to. */
  const tenant = onProfilePage() ? readLastTenant() : ''
  return tenant === '' ? [] : listInTenant({ tenant }, 'auth.listPersonalTokens')
}

export default defineResource({
  operations: {
    me: 'fetchMe',
    outbox: 'fetchOutbox',
    sessions: 'fetchSessions',
    personalTokens: 'fetchPersonalTokens'
  },
  io: {
    me: { input: 'catalog-scope-query', output: 'catalog-me-result' },
    outbox: { input: 'catalog-scope-query', output: 'catalog-list-result' },
    sessions: { input: 'catalog-scope-query', output: 'catalog-list-result' },
    personalTokens: { input: 'catalog-scope-query', output: 'catalog-list-result' }
  },
  reads: ['me', 'outbox', 'sessions', 'personalTokens'],
  tags: {
    me: ['service-data'],
    outbox: ['service-data'],
    sessions: ['service-data'],
    personalTokens: ['service-data']
  }
})
