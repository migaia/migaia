/**
 * Backend acceptance tests covering:
 *
 * - Sign-up session issuance parity with login (`Part-Session-Set` -> immediate `auth.me`,
 *   `org.listWorkspaces`, `org.createWorkspace`, `org.createProject` all return 200).
 * - Concurrent `auth.login` requests never fail with 500 on the SQLite transaction layer.
 * - Tenant-level `POST /t/:tenant/cmd/audit.list` returns 200 with real recorded entries for
 *   workspace creation, project creation, tree push, build, publish, promote, and rollback.
 * - `org.createProject` with `preset` seeds a real starter tree so `GET .../map` returns a rich
 *   labeled graph immediately and build/publish/promote/rollback work on a fresh no-seed project.
 */
import { afterEach, describe, expect, it } from 'vitest'
import type { IProjectMapResponse } from '../src/project-map.ts'
import { IdentityHeader } from '../src/text.ts'
import { CONSOLE, Harness, key } from './identity/harness.ts'

/** Open catalog harnesses closed after each test. */
const open: Harness[] = []

afterEach(async () => {
  for (const h of open.splice(0)) await h.close()
})

/** Opens a fresh empty catalog harness and registers it for teardown. */
async function openHarness(): Promise<Harness> {
  /** Fresh in-memory SQLite catalog harness with zero seeded users or projects. */
  const h = await Harness.open({ catalogFacts: true })
  open.push(h)
  return h
}

describe('catalog backend signup session, concurrent login, tenant audit.list, and preset starter map', () => {
  it('issues a working session on auth.signup and handles concurrent auth.login without 500', async () => {
    /** Empty catalog harness. */
    const h = await openHarness()

    // Sign up via raw command call and verify `Part-Session-Set` + `Part-Session-Max-Age` headers.
    const signupRes = await h.call(
      'auth.signup',
      {
        email: 'fresh@example.com',
        displayName: 'Fresh Operator',
        password: 'strong-password-1234'
      },
      {}
    )
    expect(signupRes.status).toBe(200)
    const session = signupRes.headers.get(IdentityHeader.sessionSet)
    expect(typeof session).toBe('string')
    expect((session ?? '').length).toBeGreaterThan(10)
    expect(Number(signupRes.headers.get(IdentityHeader.sessionMaxAge))).toBeGreaterThan(0)

    const userId = (
      signupRes.body as { readonly output: { readonly user: { readonly id: string } } }
    ).output.user.id

    // Immediate post-signup calls succeed with 200 using the signup session (never 401).
    const meRes = await h.call('auth.me', {}, { session: session! })
    expect(meRes.status).toBe(200)

    const wsListRes = await h.call('org.listWorkspaces', {}, { session: session!, tenant: userId })
    expect(wsListRes.status).toBe(200)

    // Five concurrent `auth.login` calls for the same email all return 200 (zero 500s).
    const concurrentLogins = await Promise.all(
      Array.from({ length: 5 }, () =>
        h.call('auth.login', { email: 'fresh@example.com', password: 'strong-password-1234' }, {})
      )
    )
    for (const res of concurrentLogins) {
      expect(res.status).toBe(200)
      expect(typeof res.headers.get(IdentityHeader.sessionSet)).toBe('string')
    }
  })

  it('seeds a rich starter graph when org.createProject specifies a preset and records all delivery events in tenant audit.list', async () => {
    /** Empty catalog harness. */
    const h = await openHarness()
    const user = await h.signup('journey@example.com', 'Journey User')
    const tenant = user.id

    // Create workspace and preset-seeded project.
    const wsRes = await h.call(
      'org.createWorkspace',
      { idempotencyKey: key(), id: 'core', title: 'Core Workspace' },
      { session: user.session, tenant }
    )
    expect(wsRes.status).toBe(200)

    const projRes = await h.call(
      'org.createProject',
      {
        idempotencyKey: key(),
        id: 'portal',
        title: 'Admin Portal',
        preset: 'tianshu-starter'
      },
      { session: user.session, tenant, workspace: 'core' }
    )
    expect(projRes.status).toBe(200)

    /** Base HTTP path for the newly created project. */
    const base = `/t/${tenant}/w/core/p/portal`

    // Project map immediately returns a rich labeled graph with zero problems (rev 1, not empty rev 0).
    const mapRes = await h.request('GET', `${base}/map`, undefined, { session: user.session })
    expect(mapRes.status).toBe(200)
    const map = mapRes.body as IProjectMapResponse
    expect(map.problems).toEqual([])
    expect(map.overlay.rev).toBe(1)
    expect(map.nodes.length).toBeGreaterThanOrEqual(8)
    expect(map.edges.length).toBeGreaterThanOrEqual(5)
    expect(map.nodes.some((n) => n.id === 'page:home')).toBe(true)
    expect(map.nodes.some((n) => n.id === 'store:workspace-items')).toBe(true)
    expect(map.nodes.some((n) => n.id === 'resource:items-api')).toBe(true)
    expect(map.nodes.some((n) => n.id === 'effect:refresh-items')).toBe(true)

    // Full delivery lifecycle on the fresh preset project: build 1 -> publish dev -> promote prod -> build 2 -> publish prod -> rollback prod.
    const b1Res = await h.request(
      'POST',
      `${base}/builds`,
      {},
      { session: user.session, origin: CONSOLE }
    )
    expect(b1Res.status).toBe(200)
    const b1Id = (b1Res.body as { readonly build: { readonly id: string } }).build.id

    const pubDev = await h.request(
      'POST',
      `${base}/env/dev/publish`,
      { buildId: b1Id },
      { session: user.session, origin: CONSOLE }
    )
    expect(pubDev.status).toBe(200)

    const promProd = await h.request(
      'POST',
      `${base}/env/prod/promote`,
      { from: 'dev' },
      { session: user.session, origin: CONSOLE }
    )
    expect(promProd.status).toBe(200)

    const b2Res = await h.request(
      'POST',
      `${base}/builds`,
      {},
      { session: user.session, origin: CONSOLE }
    )
    expect(b2Res.status).toBe(200)
    const b2Id = (b2Res.body as { readonly build: { readonly id: string } }).build.id

    const pubProd2 = await h.request(
      'POST',
      `${base}/env/prod/publish`,
      { buildId: b2Id },
      { session: user.session, origin: CONSOLE }
    )
    expect(pubProd2.status).toBe(200)

    const rollbackProd = await h.request(
      'POST',
      `${base}/env/prod/rollback`,
      {},
      { session: user.session, origin: CONSOLE }
    )
    expect(rollbackProd.status).toBe(200)

    // Tenant-level `POST /t/:tenant/cmd/audit.list` returns 200 (never 404) with all recorded events.
    const auditRes = await h.request(
      'POST',
      `/t/${tenant}/cmd/audit.list`,
      { input: { limit: 50 } },
      { session: user.session, origin: CONSOLE }
    )
    expect(auditRes.status).toBe(200)
    const auditItems = (
      auditRes.body as {
        readonly output: { readonly items: readonly { readonly command: string }[] }
      }
    ).output.items
    const commands = new Set(auditItems.map((item) => item.command))
    expect(commands.has('org.createWorkspace')).toBe(true)
    expect(commands.has('org.createProject')).toBe(true)
    expect(commands.has('delivery.build')).toBe(true)
    expect(commands.has('delivery.publish')).toBe(true)
    expect(commands.has('delivery.promote')).toBe(true)
    expect(commands.has('delivery.rollback')).toBe(true)
  })
})
