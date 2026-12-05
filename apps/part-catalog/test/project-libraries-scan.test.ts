/**
 * Project pages that scan a project (integrations, material center) see it as a build does: a
 * project that uses a library project of its workspace (`../<library>` in `part.config.ts`) is
 * scanned with that library beside it, instead of failing because the library folder is missing.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { Org } from './org.ts'

/** Open fixtures closed after each test. */
const opened: Org[] = []

afterEach(async () => {
  for (const org of opened.splice(0)) await org.close()
})

/** Project config of a site that uses the `ui-lib` project of its workspace. */
const CONFIG = `import { defineProjectConfig } from '@migaia/part-host'

export default defineProjectConfig({
  plugins: [],
  libraries: { 'ui-lib': '../ui-lib' }
})
`

/** Org with `shop/site` using the library project `shop/ui-lib`. */
async function openOrg(): Promise<Org> {
  /** Fresh catalog fixture. */
  const org = await Org.open()
  opened.push(org)
  await org.project('ui-lib')
  /** Tree push of the library project. */
  const pushedLibrary = await org.h.request(
    'PUT',
    `/t/${org.tenant}/w/shop/p/ui-lib/tree`,
    {
      base: 0,
      changes: [
        { path: 'part.project.json', content: JSON.stringify({ org: 'shop', project: 'ui-lib' }) }
      ]
    },
    { session: org.owner.session }
  )
  expect(pushedLibrary.status).toBe(200)
  /** Tree push of the site. */
  const pushedSite = await org.h.request(
    'PUT',
    `/t/${org.tenant}/w/shop/p/site/tree`,
    {
      base: 0,
      changes: [
        { path: 'part.project.json', content: JSON.stringify({ org: 'shop', project: 'site' }) },
        { path: 'part.config.ts', content: CONFIG },
        {
          path: 'pages/home.json',
          content: JSON.stringify({
            id: 'home',
            route: '/',
            root: { id: 'home-root', part: 'box' }
          })
        }
      ]
    },
    { session: org.owner.session }
  )
  expect(pushedSite.status).toBe(200)
  return org
}

describe('project scans with workspace libraries', () => {
  it('lists the integrations of a project that uses a workspace library', async () => {
    const org = await openOrg()
    /** Integrations answer of the site. */
    const res = await org.h.request(
      'GET',
      `/t/${org.tenant}/w/shop/p/site/integrations`,
      undefined,
      { session: org.owner.session }
    )
    expect(res.status).toBe(200)
  })

  it('opens the material center of a project that uses a workspace library', async () => {
    const org = await openOrg()
    /** Material center answer of the site. */
    const res = await org.h.request(
      'GET',
      `/t/${org.tenant}/w/shop/p/site/material-center`,
      undefined,
      { session: org.owner.session }
    )
    expect(res.status).toBe(200)
  })
})
