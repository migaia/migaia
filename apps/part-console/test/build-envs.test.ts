/**
 * Which environment serves which build:
 *
 * - The build list shows the newest build first (the service lists oldest first), keeps the service's
 *   environment pointers and tags each build with the environments that serve it;
 * - The delivery pipeline shows the build each environment serves, so a promoted build appears under
 *   production;
 * - The build table names every environment a build is in, and says when it is in none.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { computeBuildsAuditView } from '../metadata/derives/builds-audit-view.ts'
import { computeProjectView } from '../metadata/derives/project-view.ts'
import { tConsole } from '../metadata/messages/console.ts'
import { fetchBuilds } from '../metadata/resources/delivery.ts'

afterEach(() => {
  vi.unstubAllGlobals()
})

/** Two builds: `b2` is in staging and production, `b1` in none. */
const BUILDS = [
  { id: 'b-2-aaaaaaaa', status: 'succeeded', envs: ['staging', 'prod'] },
  { id: 'b-1-bbbbbbbb', status: 'succeeded', envs: [] }
]

describe('build list', () => {
  it('lists the newest build first, tagged with the environments that serve it', async () => {
    vi.stubGlobal(
      'fetch',
      async () =>
        new Response(
          JSON.stringify({
            ok: true,
            output: {
              builds: [
                { id: 'b-1-bbbbbbbb', status: 'succeeded' },
                { id: 'b-2-aaaaaaaa', status: 'succeeded' }
              ],
              envs: { staging: { buildId: 'b-2-aaaaaaaa' }, prod: { buildId: 'b-2-aaaaaaaa' } }
            }
          }),
          { status: 200 }
        )
    )
    expect(await fetchBuilds({ tenant: 'acme', workspace: 'shop', project: 'site' })).toEqual(
      BUILDS
    )
  })
})

describe('delivery pipeline', () => {
  it('shows the promoted build under production', () => {
    /** Project view over the builds. */
    const view = computeProjectView({
      session: {
        locale: 'en',
        activeTenant: 'acme',
        activeWorkspace: 'shop',
        activeProject: 'site'
      },
      catalog: { builds: BUILDS }
    })
    /** Pipeline step `id`. */
    const step = (id: string) => view.deliverySteps.find((s) => s.id === id)
    expect(step('staging')?.live).toBe(true)
    expect(step('prod')?.live).toBe(true)
    expect(step('prod')?.subtitle).toContain('aaaaaaaa')
  })

  it('shows nothing under production before a promote', () => {
    /** Project view over a staged build only. */
    const view = computeProjectView({
      session: { locale: 'en' },
      catalog: { builds: [{ id: 'b-3-cccccccc', status: 'succeeded', envs: ['staging'] }] }
    })
    expect(view.deliverySteps.find((s) => s.id === 'prod')?.live).toBe(false)
  })
})

describe('staging app link', () => {
  it('offers the running app of staging, else of dev, only once a build serves it', () => {
    /** Session of the project page. */
    const session = {
      locale: 'en',
      activeTenant: 'acme',
      activeWorkspace: 'shop',
      activeProject: 'site'
    }
    /** A project copied a moment ago: no build yet, so staging has nothing to serve. */
    const fresh = computeProjectView({ session, catalog: { builds: [] } })
    expect([fresh.hasDevApp, fresh.devAppHref]).toEqual([false, ''])
    /** A project published to the dev environment only, as the demo seed does. */
    const dev = computeProjectView({
      session,
      catalog: { builds: [{ id: 'b-1-dddddddd', status: 'succeeded', envs: ['dev'] }] }
    })
    expect([dev.hasDevApp, dev.devAppHref, dev.devAppLabel]).toEqual([
      true,
      '/api/t/acme/w/shop/p/site/envs/dev/',
      tConsole('en', 'builds.envDev')
    ])
    /** The same project once a build serves staging. */
    const staged = computeProjectView({ session, catalog: { builds: BUILDS } })
    expect([staged.hasDevApp, staged.devAppHref, staged.devAppLabel]).toEqual([
      true,
      '/api/t/acme/w/shop/p/site/envs/staging/',
      tConsole('en', 'delivery.stageStaging')
    ])
  })
})

describe('build table', () => {
  it('names every environment of a build, or says it is in none', () => {
    /** Table view. */
    const view = computeBuildsAuditView({
      session: { locale: 'en' },
      ui: {},
      catalog: { builds: BUILDS }
    })
    expect(view.buildRows.map((r) => r.env)).toEqual([
      `${tConsole('en', 'builds.envStaging')}${tConsole('en', 'gov.listSeparator')}${tConsole('en', 'builds.envProd')}`,
      tConsole('en', 'builds.envNone')
    ])
  })
})
