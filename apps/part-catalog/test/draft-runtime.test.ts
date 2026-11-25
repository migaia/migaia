import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { Org } from './org.ts'

/** Fixtures to close. */
const open: Org[] = []

afterEach(async () => {
  for (const org of open.splice(0)) await org.close()
})

/** Fixture project directory. */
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

/** A legacy runtime remote module draft rejected under build-time Tianshu codegen. */
const EFFECT = `import { defineEffect } from '@migaia/part-host'\n\nexport default defineEffect({\n  run: 'extra',\n  reads: [],\n  writes: [],\n  resources: []\n})\n`

describe('draft runtime', () => {
  it('rejects retired runtime remote module bundles and keeps draft routes isolated by tenant', async () => {
    const org = await Org.open({ projectDir: PROJECT })
    open.push(org)
    await org.manifest()
    const saved = await org.save('site', [
      { kind: 'module', name: 'effects/extra.ts', base: null, source: EFFECT }
    ])
    expect(saved.result.ok).toBe(false)
    const artifact = saved.result.artifacts[0]
    expect(artifact?.status).toBe('rejected')
    expect(artifact?.issues[0]?.code).toBe('remote.build')

    const runtime = await org.read('draft.runtime', { project: 'site' })
    expect(runtime.modules).toEqual([])

    const unknown = await org.h.request(
      'GET',
      `/t/${org.tenant}/w/shop/p/site/drafts/src/${encodeURIComponent('effects/none.ts')}`,
      undefined,
      { session: org.owner.session }
    )
    expect(unknown.status).toBe(404)
    const stranger = await org.member('s@x.io')
    expect(
      (
        await org.h.request(
          'GET',
          `/t/${org.tenant}/w/shop/p/site/drafts/src/${encodeURIComponent('effects/extra.ts')}`,
          undefined,
          { session: stranger.session }
        )
      ).body.error?.code
    ).toBe('SCOPE_NOT_FOUND')
  }, 120000)
})
