/**
 * Shipping a governance asset, as an owner and a downstream project see it:
 *
 * - Every release keeps its changelog note, version, channel, author and time;
 * - A ship can be previewed first (`dryRun`): it answers the next version, the line diff against the
 *   previous release and the projects that will be offered the upgrade, and stores nothing;
 * - Channels are the delivery environment names (`dev`, `staging`, `prod`); any other name is refused
 *   instead of being turned into `staging`;
 * - The line diff marks only the changed middle, with a little unchanged context around it.
 */
import { describe, expect, test } from 'vitest'
import { diffTextLines, TextDiffOp } from '../src/text-diff.ts'
import { IdentityHeader } from '../src/text.ts'
import { Harness, key } from './identity/harness.ts'

/** Model source of the first release. */
const SOURCE_V1 = [
  "import { defineModel } from '@migaia/part-host'",
  '',
  'export default defineModel({',
  "  fields: { orderId: { type: 'string' } }",
  '})'
].join('\n')

/** Model source of the second release: one field line changed. */
const SOURCE_V2 = SOURCE_V1.replace(
  "  fields: { orderId: { type: 'string' } }",
  "  fields: { orderId: { type: 'string' }, totalCents: { type: 'number' } }"
)

/** Owner session, tenant and one project, set up on a fresh harness. */
type ISetup = { readonly session: string; readonly tenant: string }

/** Signs up an owner and creates workspace `ws` with project `shop`. */
async function setup(h: Harness): Promise<ISetup> {
  /** Signup answer. */
  const signup = await h.call('auth.signup', {
    email: 'ship-owner@acme.test',
    displayName: 'Ship Owner',
    password: 'strong-password-1234'
  })
  /** Owner session. */
  const session = signup.headers.get(IdentityHeader.sessionSet)!
  /** Identity snapshot. */
  const me = await h.call('auth.me', {}, { session })
  /** Tenant id. */
  const tenant = (me.body.output as { tenants: { id: string }[] }).tenants[0]!.id
  await h.call(
    'org.createWorkspace',
    { idempotencyKey: key(), id: 'ws', title: 'Workspace' },
    { session, tenant }
  )
  await h.call(
    'org.createProject',
    { idempotencyKey: key(), id: 'shop', title: 'Shop', preset: 'tianshu-web' },
    { session, tenant, workspace: 'ws' }
  )
  return { session, tenant }
}

/** Saves the org model asset with `source`. */
async function saveModel(h: Harness, s: ISetup, source: string): Promise<void> {
  /** Upsert answer. */
  const answer = await h.call(
    'governance.upsert',
    { id: 'order-summary', scope: 'org', name: 'Order Summary', source },
    { session: s.session, tenant: s.tenant }
  )
  expect(answer.status).toBe(200)
}

/** Calls `governance.ship` for the org model asset with extra `input` fields. */
function ship(h: Harness, s: ISetup, input: Record<string, unknown>) {
  return h.call(
    'governance.ship',
    { id: 'order-summary', kind: 'model', scope: 'org', bump: 'minor', ...input },
    { session: s.session, tenant: s.tenant }
  )
}

describe('governance ship', () => {
  test('records changelog per release, previews diff and consumers, and keeps delivery channel names', async () => {
    /** In-process catalog. */
    const h = await Harness.open({ catalogFacts: true })
    try {
      /** Owner and project. */
      const s = await setup(h)
      await saveModel(h, s, SOURCE_V1)
      /** Project takes the asset from upstream. */
      const synced = await h.request(
        'POST',
        `/t/${s.tenant}/w/ws/p/shop/cmd/governance.sync`,
        { input: { apply: true } },
        { session: s.session }
      )
      expect(synced.status).toBe(200)

      /** First release, to prod. */
      const first = await ship(h, s, { channel: 'prod', changelog: 'first release' })
      expect(first.status).toBe(200)
      expect(first.body.output.asset.version).toBe('0.2.0')
      expect(first.body.output.asset.releases).toEqual([
        expect.objectContaining({ version: '0.2.0', channel: 'prod', changelog: 'first release' })
      ])
      // Nothing was shipped before: every line is new.
      expect(
        (first.body.output.diff as { op: string }[]).every((line) => line.op === TextDiffOp.added)
      ).toBe(true)

      await saveModel(h, s, SOURCE_V2)
      /** Preview of the second release. */
      const preview = await ship(h, s, { channel: 'dev', changelog: 'add total', dryRun: true })
      expect(preview.status).toBe(200)
      expect(preview.body.output.dryRun).toBe(true)
      expect(preview.body.output.fromVersion).toBe('0.2.0')
      expect(preview.body.output.asset.version).toBe('0.3.0')
      expect(preview.body.output.diff).toEqual(
        expect.arrayContaining([
          { op: TextDiffOp.removed, text: "  fields: { orderId: { type: 'string' } }" },
          {
            op: TextDiffOp.added,
            text: "  fields: { orderId: { type: 'string' }, totalCents: { type: 'number' } }"
          }
        ])
      )
      // The synced project holds the first release, so it is offered the upgrade.
      expect(preview.body.output.consumers).toEqual([{ workspace: 'ws', project: 'shop' }])
      /** Stored asset after the preview. */
      const listed = await h.call('governance.list', {}, { session: s.session, tenant: s.tenant })
      /** The model as stored. */
      const stored = (listed.body.output.items as { id: string; version: string }[]).find(
        (asset) => asset.id === 'order-summary'
      )
      expect(stored?.version).toBe('0.2.0')

      /** Second release, to dev. */
      const second = await ship(h, s, { channel: 'dev', changelog: 'add total' })
      expect(second.status).toBe(200)
      expect(second.body.output.asset.channel).toBe('dev')
      expect(
        (second.body.output.asset.releases as { changelog: string }[]).map((r) => r.changelog)
      ).toEqual(['first release', 'add total'])

      /** Unknown channel. */
      const refused = await ship(h, s, { channel: 'qa' })
      expect(refused.status).toBe(422)
      expect(refused.body.error?.code).toBe('COMMAND_INPUT_INVALID')
    } finally {
      await h.close()
    }
  })
})

describe('governance ship of a missing asset', () => {
  test('is refused as not found and stores nothing', async () => {
    /** In-process catalog. */
    const h = await Harness.open({ catalogFacts: true })
    try {
      /** Owner. */
      const s = await setup(h)
      /** Ship of an asset never saved. */
      const answer = await ship(h, s, { channel: 'prod', dryRun: true })
      expect(answer.status).toBe(404)
      expect(answer.body.error?.code).toBe('ASSET_NOT_FOUND')
      /** Real ship of it. */
      const real = await ship(h, s, { channel: 'prod' })
      expect(real.status).toBe(404)
      /** Stored assets. */
      const listed = await h.call('governance.list', {}, { session: s.session, tenant: s.tenant })
      expect(listed.body.output.items).toEqual([])
    } finally {
      await h.close()
    }
  })
})

describe('text line diff', () => {
  test('marks only the changed middle with up to two unchanged lines around it', () => {
    /** Before text. */
    const before = ['a', 'b', 'c', 'd', 'old', 'e', 'f', 'g', 'h'].join('\n')
    /** After text. */
    const after = ['a', 'b', 'c', 'd', 'new', 'extra', 'e', 'f', 'g', 'h'].join('\n')
    expect(diffTextLines(before, after)).toEqual([
      { op: TextDiffOp.same, text: 'c' },
      { op: TextDiffOp.same, text: 'd' },
      { op: TextDiffOp.removed, text: 'old' },
      { op: TextDiffOp.added, text: 'new' },
      { op: TextDiffOp.added, text: 'extra' },
      { op: TextDiffOp.same, text: 'e' },
      { op: TextDiffOp.same, text: 'f' }
    ])
  })

  test('answers no lines for equal texts and only added lines from empty', () => {
    expect(diffTextLines('x\ny', 'x\ny')).toEqual([])
    expect(diffTextLines('', 'x\ny')).toEqual([
      { op: TextDiffOp.added, text: 'x' },
      { op: TextDiffOp.added, text: 'y' }
    ])
  })
})
