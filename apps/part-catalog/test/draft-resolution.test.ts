import { hashBytes } from '@migaia/part-contract'
import { afterEach, describe, expect, it } from 'vitest'
import { processChangeset } from '../src/drafts.ts'
import { runPrune } from '../src/project-work.ts'
import type { IDraftRecord } from '../src/records.ts'
import { StoreKey } from '../src/text.ts'
import { blueprintArtifact, codeOf, key, NOTE, Org } from './org.ts'

/** Fixtures to close after each test. */
const open: Org[] = []

afterEach(async () => {
  for (const org of open.splice(0)) await org.close()
})

/** Opens an Org fixture and registers it for cleanup. */
async function openOrg(): Promise<Org> {
  /** Opened fixture. */
  const org = await Org.open()
  open.push(org)
  return org
}

/** Creates a valid minimal PNG payload with unique bytes per seed. */
function makePng(seed: number): Uint8Array {
  /** PNG buffer. */
  const bytes = new Uint8Array(40)
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52])
  new DataView(bytes.buffer).setUint32(16, 16)
  new DataView(bytes.buffer).setUint32(20, 16)
  bytes[39] = seed
  return bytes
}

/** Uploads an asset to `project` and returns its hash and HTTP answer. */
async function uploadAsset(
  org: Org,
  bytes: Uint8Array,
  name = 'img.png',
  project = 'site'
): Promise<{ readonly hash: string; readonly answer: Awaited<ReturnType<Org['h']['request']>> }> {
  /** Content hash. */
  const hash = await hashBytes(bytes)
  /** Upload response. */
  const answer = await org.h.request(
    'PUT',
    `/t/${org.tenant}/w/shop/p/${project}/assets/${hash}`,
    bytes,
    {
      session: org.owner.session,
      headers: { 'content-type': 'image/png', 'x-asset-name': encodeURIComponent(name) }
    }
  )
  return { hash, answer }
}

/** Creates a fragment descriptor whose root node renders `tag`. */
function fragmentDescriptor(id: string, tag = 'ui.box@1') {
  return { kind: 'fragment', id, fragment: { node: { tag } } }
}

/** Builds snapshot bytes with optional extra descriptors and blueprints. */
function buildSnapshotBytes(
  project: string,
  blueprints: readonly Record<string, unknown>[],
  descriptors: readonly Record<string, unknown>[] = [{ kind: 'part', id: 'ui.box@1' }],
  tag = 'v1'
): Uint8Array {
  return new TextEncoder().encode(
    JSON.stringify({
      lock: {
        format: 1,
        project,
        tag,
        blueprints: blueprints.map((bp) => ({
          id: bp.id,
          version: 1,
          hash: 'sha256-' + 'A'.repeat(43)
        })),
        definitions: descriptors.map((d) => d.id),
        modules: []
      },
      blueprints,
      descriptors
    })
  )
}

describe('draft conflict resolution, restoration, rebase and changeset validation', () => {
  it('resolves per-pointer without touching unrelated modules, strips conflictsSince, validates value, and refreshes pins', async () => {
    /** Fixture with manifest and a shared workspace material. */
    const org = await openOrg()
    await org.manifest()
    const mat = await org.ok('material.create', {
      scope: { level: 'workspace', id: 'shop' },
      note: NOTE,
      descriptor: fragmentDescriptor('w-shop.card@1')
    })
    await org.ok('material.activate', {
      id: 'w-shop.card@1',
      expectedVersion: 1,
      revision: mat.revision.revision,
      note: NOTE
    })

    // Seed base snapshot -> publish dev (base has tag ui.box@1, props { a: 'base' }).
    await org.save('site', [
      blueprintArtifact('home', null, {
        id: 'root',
        tag: 'ui.box@1',
        facets: { props: { a: 'base' } }
      })
    ])
    await org.ok('release.publish', { project: 'site', env: 'dev', note: NOTE })

    // Draft modifies both tag AND props on /root, plus has an unrelated module named 'home'.
    await org.save('site', [
      blueprintArtifact('home', (await org.draft('site')).blueprints[0].hash, {
        id: 'root',
        tag: 'ui.text@1',
        facets: { props: { a: 'ours' } }
      })
    ])
    /** Draft key for injecting an unrelated module sharing the key name 'home'. */
    const draftKey = StoreKey.p.draft(StoreKey.projectScope(org.tenant, 'shop', 'site'))
    const storedDraft = (await org.h.store.kv.json<IDraftRecord>(draftKey)) as IDraftRecord
    await org.h.store.kv.put(draftKey, {
      ...storedDraft,
      modules: [
        {
          name: 'home',
          source: 'export default 1',
          built: {
            name: 'home',
            id: 'sha256-' + 'A'.repeat(43),
            url: 'drafts/m/a.js',
            integrity: 'sha384-abc',
            exports: []
          }
        }
      ]
    })

    // Upload a conflicting dev snapshot changing both tag and props on the same root node.
    const theirsBytes = buildSnapshotBytes(
      'site',
      [
        {
          id: 'home',
          version: 1,
          root: { id: 'root', tag: 'w-shop.card@1', facets: { props: { a: 'theirs' } } }
        }
      ],
      [
        { kind: 'part', id: 'ui.box@1' },
        { kind: 'part', id: 'ui.text@1' },
        fragmentDescriptor('w-shop.card@1')
      ],
      'v2'
    )
    const theirsHash = await hashBytes(theirsBytes)
    const up = await org.h.request(
      'PUT',
      `/t/${org.tenant}/w/shop/p/site/snapshots/${theirsHash}`,
      theirsBytes,
      { session: org.owner.session }
    )
    expect(up.status, up.text).toBe(200)
    await org.ok('release.publish', {
      project: 'site',
      env: 'dev',
      from: `snapshot:${theirsHash}`,
      note: NOTE
    })

    // Confirm two conflicts exist on blueprint 'home' (tag and props) and conflictsSince is set.
    const conflicted = (await org.h.store.kv.json<IDraftRecord>(draftKey)) as IDraftRecord
    expect(conflicted.conflicts.length).toBe(2)
    expect(conflicted.conflictsSince).toBeDefined()

    // Reject choice: 'value' when target blueprint is missing or blueprint id mismatches or invalid rule.
    expect(
      codeOf(
        await org.cmd('draft.resolve', {
          idempotencyKey: key(),
          project: 'site',
          expectedVersion: conflicted.version,
          resolutions: [
            { key: 'missing', pointer: '/root/tag', choice: 'value', value: 'ui.box@1' }
          ]
        })
      )
    ).toBe('COMMAND_INPUT_INVALID')
    expect(
      codeOf(
        await org.cmd('draft.resolve', {
          idempotencyKey: key(),
          project: 'site',
          expectedVersion: conflicted.version,
          resolutions: [{ key: 'home', pointer: '/id', choice: 'value', value: 'hijacked' }]
        })
      )
    ).toBe('COMMAND_INPUT_INVALID')
    expect(
      codeOf(
        await org.cmd('draft.resolve', {
          idempotencyKey: key(),
          project: 'site',
          expectedVersion: conflicted.version,
          resolutions: [
            { key: 'home', pointer: '/root/tag', choice: 'value', value: 'unknown.part@1' }
          ]
        })
      )
    ).toBe('COMMAND_INPUT_INVALID')

    // Resolve ONLY /root/tag with 'theirs': must not delete unrelated module 'home', must keep /root/facets/props conflict.
    const firstResolve = await org.ok('draft.resolve', {
      project: 'site',
      expectedVersion: conflicted.version,
      resolutions: [{ key: 'home', pointer: '/root/tag', choice: 'theirs' }]
    })
    expect(firstResolve.remaining).toBe(1)
    const afterFirst = (await org.h.store.kv.json<IDraftRecord>(draftKey)) as IDraftRecord
    expect(afterFirst.modules.map((m) => m.name)).toEqual(['home'])
    expect(afterFirst.blueprints[0]?.document.root.tag).toBe('w-shop.card@1')
    expect(afterFirst.blueprints[0]?.document.root.facets?.props).toEqual({ a: 'ours' })
    expect(afterFirst.pins['w-shop.card@1']).toBeDefined()
    expect(afterFirst.conflictsSince).toBeDefined()

    // Resolve the second pointer conflict -> remaining 0 and conflictsSince stripped.
    const secondResolve = await org.ok('draft.resolve', {
      project: 'site',
      expectedVersion: afterFirst.version,
      resolutions: [{ key: 'home', pointer: '/root/facets/props', choice: 'ours' }]
    })
    expect(secondResolve.remaining).toBe(0)
    const afterSecond = (await org.h.store.kv.json<IDraftRecord>(draftKey)) as IDraftRecord
    expect(afterSecond.conflicts).toEqual([])
    expect(afterSecond.conflictsSince).toBeUndefined()
  })

  it('draft.restore clears conflicts, omits conflictsSince, and refreshes pins', async () => {
    /** Fixture with a conflicted draft restored to an earlier checkpoint referencing a material. */
    const org = await openOrg()
    await org.manifest()
    const mat = await org.ok('material.create', {
      scope: { level: 'workspace', id: 'shop' },
      note: NOTE,
      descriptor: fragmentDescriptor('w-shop.banner@1')
    })
    await org.ok('material.activate', {
      id: 'w-shop.banner@1',
      expectedVersion: 1,
      revision: mat.revision.revision,
      note: NOTE
    })
    await org.save('site', [blueprintArtifact('home', null, { tag: 'w-shop.banner@1' })])
    const ckpt = (await org.draft('site')).latestCheckpoint as string

    // Manually put conflicts, conflictsSince and empty pins on draft, then restore.
    const draftKey = StoreKey.p.draft(StoreKey.projectScope(org.tenant, 'shop', 'site'))
    const current = (await org.h.store.kv.json<IDraftRecord>(draftKey)) as IDraftRecord
    await org.h.store.kv.put(draftKey, {
      ...current,
      blueprints: [],
      pins: {},
      conflicts: [{ blueprint: 'home' }],
      conflictsSince: new Date(org.h.now).toISOString()
    })

    await org.ok('draft.restore', {
      project: 'site',
      expectedVersion: current.version,
      ref: ckpt,
      note: NOTE
    })
    const restored = (await org.h.store.kv.json<IDraftRecord>(draftKey)) as IDraftRecord
    expect(restored.conflicts).toEqual([])
    expect(restored.conflictsSince).toBeUndefined()
    expect(restored.pins['w-shop.banner@1']).toBeDefined()
  })

  it('updates draft usage index and pins on dev rebase, and runPrune tolerates purged project', async () => {
    /** Fixture with asset and material referenced by an uploaded dev snapshot. */
    const org = await openOrg()
    await org.manifest()
    const mat = await org.ok('material.create', {
      scope: { level: 'workspace', id: 'shop' },
      note: NOTE,
      descriptor: fragmentDescriptor('w-shop.tile@1')
    })
    await org.ok('material.activate', {
      id: 'w-shop.tile@1',
      expectedVersion: 1,
      revision: mat.revision.revision,
      note: NOTE
    })
    const uploaded = await uploadAsset(org, makePng(1))
    const snapBytes = buildSnapshotBytes(
      'site',
      [
        {
          id: 'home',
          version: 1,
          root: { tag: 'w-shop.tile@1', facets: { props: { img: `asset:${uploaded.hash}` } } }
        }
      ],
      [fragmentDescriptor('w-shop.tile@1')],
      'v1'
    )
    const snapHash = await hashBytes(snapBytes)
    expect(
      (
        await org.h.request(
          'PUT',
          `/t/${org.tenant}/w/shop/p/site/snapshots/${snapHash}`,
          snapBytes,
          {
            session: org.owner.session
          }
        )
      ).status
    ).toBe(200)

    await org.ok('release.publish', {
      project: 'site',
      env: 'dev',
      from: `snapshot:${snapHash}`,
      note: NOTE
    })

    // Draft was rebased cleanly onto snapHash: usage index for 'draft' layer and pins must be updated.
    const usages = await org.read('asset.usages', { project: 'site', id: uploaded.hash })
    expect(usages.items.some((item: { layer: string }) => item.layer === 'draft')).toBe(true)
    const draft = await org.draft('site')
    expect(draft.pins.some((p: { materialId: string }) => p.materialId === 'w-shop.tile@1')).toBe(
      true
    )

    // runPrune on a missing/purged project prefix must resolve without throwing or auditing rejected.
    const purgedPrefix = StoreKey.projectScope(org.tenant, 'shop', 'purged-gone')
    await expect(
      runPrune(
        {
          identity: org.h.service.identity,
          audit: org.h.service.audit,
          dirs: { byProject: new Map() },
          publicBase: 'http://catalog.test',
          log: () => {}
        },
        org.h.store,
        purgedPrefix,
        { tenant: org.tenant, workspace: 'shop', project: 'purged-gone' }
      )
    ).resolves.toBeUndefined()
  })

  it('rejects mismatched blueprint id, avoids stringifying undefined code, and revalidates after module removal', async () => {
    /** Empty base draft with a draft module exporting custom.act@1. */
    const baseDraft = {
      blueprints: [],
      modules: [
        {
          name: 'custom.ts',
          source: 'export default 1',
          built: {
            name: 'custom.ts',
            id: 'sha256-' + 'B'.repeat(43),
            url: 'drafts/m/b.js',
            integrity: 'sha384-def',
            exports: [{ kind: 'effect' as const, id: 'custom.act@1' }]
          }
        }
      ],
      pins: {}
    }

    // 1. Mismatched after.id !== artifact.id must be rejected.
    const mismatch = await processChangeset(
      baseDraft,
      [
        {
          kind: 'blueprint',
          id: 'home',
          base: null,
          patch: [
            { op: 'add', path: '', value: { id: 'other', version: 1, root: { tag: 'ui.box@1' } } }
          ]
        }
      ],
      { descriptors: [{ kind: 'part', id: 'ui.box@1' }], projectDir: undefined, severity: {} }
    )
    expect(mismatch.result.ok).toBe(false)

    // 2. Patch error without `.code` must not produce literal 'undefined'.
    const noCode = await processChangeset(
      baseDraft,
      [
        {
          kind: 'blueprint',
          id: 'home',
          base: null,
          patch: [{ op: 'replace', path: '/root/missing/deep', value: 1 }]
        }
      ],
      { descriptors: [{ kind: 'part', id: 'ui.box@1' }], projectDir: undefined, severity: {} }
    )
    expect(noCode.result.ok).toBe(false)
    expect(noCode.result.artifacts[0]?.issues[0]?.code).not.toBe('undefined')

    // 3. Blueprint uses custom.act@1 then module custom.ts is removed in same changeset -> must reject.
    const customHash = await hashBytes(new TextEncoder().encode('export default 1'))
    const removedMod = await processChangeset(
      baseDraft,
      [
        {
          kind: 'blueprint',
          id: 'home',
          base: null,
          patch: [
            {
              op: 'add',
              path: '',
              value: {
                id: 'home',
                version: 1,
                root: {
                  tag: 'ui.box@1',
                  facets: { events: { click: { handler: 'custom.act@1' } } }
                }
              }
            }
          ]
        },
        { kind: 'remove', target: 'module', key: 'custom.ts', base: customHash }
      ],
      { descriptors: [{ kind: 'part', id: 'ui.box@1' }], projectDir: undefined, severity: {} }
    )
    expect(removedMod.result.ok).toBe(false)
    expect(removedMod.result.artifacts[1]?.status).toBe('rejected')
    expect(removedMod.result.artifacts[1]?.issues.length).toBeGreaterThan(0)
  })

  it('draft.resolve restores a deleted child node with choice theirs without overwriting siblings', async () => {
    /** Fixture with a 3-child blueprint where ours deletes child A while theirs modifies child A. */
    const org = await openOrg()
    await org.manifest()
    /** Base blueprint with three sibling children [a, b, c]. */
    const baseRoot = {
      tag: 'ui.box@1',
      children: [
        { id: 'a', tag: 'ui.box@1', facets: { props: { label: 'A' } } },
        { id: 'b', tag: 'ui.box@1', facets: { props: { label: 'B' } } },
        { id: 'c', tag: 'ui.box@1', facets: { props: { label: 'C' } } }
      ]
    }
    await org.save('site', [blueprintArtifact('home', null, baseRoot)])
    /** Base dev snapshot hash. */
    const baseSnapshot = (
      await org.ok('release.publish', {
        project: 'site',
        env: 'dev',
        from: (await org.draft('site')).latestCheckpoint as string,
        note: NOTE
      })
    ).release.snapshot as string

    // Upload a conflicting dev snapshot (`theirs`) that modifies child `a` -> [A', B, C].
    /** Theirs snapshot bytes modifying child `a` in place. */
    const theirsBytes = buildSnapshotBytes(
      'site',
      [
        {
          id: 'home',
          version: 1,
          root: {
            tag: 'ui.box@1',
            children: [
              { id: 'a', tag: 'ui.box@1', facets: { props: { label: 'A-theirs' } } },
              { id: 'b', tag: 'ui.box@1', facets: { props: { label: 'B' } } },
              { id: 'c', tag: 'ui.box@1', facets: { props: { label: 'C' } } }
            ]
          }
        }
      ],
      [{ kind: 'part', id: 'ui.box@1' }],
      'v2'
    )
    /** Theirs dev snapshot hash. */
    const theirsSnapshot = await hashBytes(theirsBytes)
    const uploaded = await org.h.request(
      'PUT',
      `/t/${org.tenant}/w/shop/p/site/snapshots/${theirsSnapshot}`,
      theirsBytes,
      { session: org.owner.session }
    )
    expect(uploaded.status, uploaded.text).toBe(200)

    // In our draft (based on `baseSnapshot`), delete child `a` -> [B, C], then publish `theirs` to trigger auto-rebase conflict.
    /** Draft storage key. */
    const draftKey = StoreKey.p.draft(StoreKey.projectScope(org.tenant, 'shop', 'site'))
    await org.save('site', [
      blueprintArtifact('home', (await org.draft('site')).blueprints[0].hash, {
        tag: 'ui.box@1',
        children: [
          { id: 'b', tag: 'ui.box@1', facets: { props: { label: 'B' } } },
          { id: 'c', tag: 'ui.box@1', facets: { props: { label: 'C' } } }
        ]
      })
    ])
    expect(baseSnapshot).toBeDefined()
    await org.ok('release.publish', {
      project: 'site',
      env: 'dev',
      from: `snapshot:${theirsSnapshot}`,
      note: NOTE
    })

    /** Conflicted draft after auto-rebase. */
    const conflicted = (await org.h.store.kv.json<IDraftRecord>(draftKey)) as IDraftRecord
    expect(conflicted.conflicts).toHaveLength(1)
    expect(conflicted.conflicts[0]?.pointer).toBe('/root/children/0')

    // Resolving `/root/children/0` with `theirs` must restore `a` while preserving siblings `b` and `c`.
    const resolved = await org.ok('draft.resolve', {
      project: 'site',
      expectedVersion: conflicted.version,
      resolutions: [{ key: 'home', pointer: '/root/children/0', choice: 'theirs' }]
    })
    expect(resolved.remaining).toBe(0)
    /** Resolved draft record. */
    const after = (await org.h.store.kv.json<IDraftRecord>(draftKey)) as IDraftRecord
    /** Resolved child ids and labels. */
    const children = after.blueprints[0]?.document.root.children ?? []
    expect(children.map((node) => node.id)).toEqual(['a', 'b', 'c'])
    expect(children[0]?.facets?.props).toEqual({ label: 'A-theirs' })
  })
})
