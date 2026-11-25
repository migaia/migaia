import { hashBytes } from '@migaia/part-contract'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { Org } from './org.ts'

/** Fixtures to close. */
const open: Org[] = []

afterEach(async () => {
  for (const org of open.splice(0)) await org.close()
})

/** Fixture project with the part packages for remote builds. */
const PROJECT = join(
  import.meta.dirname,
  '..',
  '..',
  '..',
  'packages',
  'partom-cli',
  'test',
  'fixtures',
  'remote-modules'
)

/** A draft effect module. */
const EFFECT = `import { defineEffect } from '@migaia/part-host'\n\nexport default defineEffect({\n  id: 'extra@1',\n  run: async (_event, ctx) => {\n    ctx.state.write('page.extra' as never, 'done' as never)\n  }\n})\n`

describe('draft runtime', () => {
  it('addresses draft modules relative to the catalog root, matching the byte routes', async () => {
    const org = await Org.open({ projectDir: PROJECT })
    open.push(org)
    await org.manifest()
    const saved = await org.save('site', [
      { kind: 'module', name: 'effects/extra.ts', base: null, source: EFFECT }
    ])
    expect(saved.result.ok, JSON.stringify(saved.result)).toBe(true)
    const runtime = await org.read('draft.runtime', { project: 'site' })
    expect(runtime.modules).toHaveLength(1)
    const module = runtime.modules[0] as { url: string; id: string }
    expect(module.url).toMatch(
      new RegExp(`^t/${org.tenant}/w/shop/p/site/drafts/m/[A-Za-z0-9_-]+\\.js$`)
    )
    const bytes = await org.h.request('GET', `/${module.url}`, undefined, {
      session: org.owner.session
    })
    expect(bytes.status).toBe(200)
    expect(await hashBytes(new TextEncoder().encode(bytes.text))).toBe(module.id)
    const sourcePath = `/t/${org.tenant}/w/shop/p/site/drafts/src/${encodeURIComponent('effects/extra.ts')}`
    const source = await org.h.request('GET', sourcePath, undefined, { session: org.owner.session })
    expect(source.status).toBe(200)
    expect(source.headers.get('content-type')).toBe('text/plain; charset=utf-8')
    expect(source.text).toBe(EFFECT)
    const unknown = await org.h.request(
      'GET',
      `/t/${org.tenant}/w/shop/p/site/drafts/src/${encodeURIComponent('effects/none.ts')}`,
      undefined,
      { session: org.owner.session }
    )
    expect(unknown.status).toBe(404)
    const stranger = await org.member('s@x.io')
    expect(
      (await org.h.request('GET', sourcePath, undefined, { session: stranger.session })).body.error
        ?.code
    ).toBe('SCOPE_NOT_FOUND')
  }, 120000)
})
