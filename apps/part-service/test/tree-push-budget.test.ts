/**
 * Source tree pushes are the editor's save stream: every saved edit is one push, and building a
 * page saves many edits a minute. Pushes therefore have a write budget of their own, larger than
 * the general write budget and separate from it, still bounded per credential.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { codeOf, Org } from './org.ts'

/** Open fixtures closed after each test. */
const openFixtures: Org[] = []

afterEach(async () => {
  for (const org of openFixtures.splice(0)) await org.close()
})

/** Pushes revision `base + 1` of `parts/a.ts` to `project` as the tenant owner. */
function push(org: Org, project: string, base: number) {
  return org.h.request(
    'PUT',
    `/t/${org.tenant}/w/shop/p/${project}/tree`,
    { base, changes: [{ path: 'parts/a.ts', content: `export const a = ${base}\n` }] },
    { session: org.owner.session }
  )
}

describe('tree push budget', () => {
  it('admits 300 pushes a minute apart from other writes, then refuses', async () => {
    /** Tenant fixture with workspace `shop`. */
    const org = await Org.open()
    openFixtures.push(org)
    await org.project('proof')
    for (let base = 0; base < 300; base += 1)
      expect((await push(org, 'proof', base)).status).toBe(200)
    /** Push past the budget. */
    const refused = await push(org, 'proof', 300)
    expect(refused.status).toBe(429)
    expect(codeOf(refused)).toBe('RATE_LIMITED')
    // The general write budget is untouched by the pushes.
    await org.project('other')
  }, 60_000)
})
