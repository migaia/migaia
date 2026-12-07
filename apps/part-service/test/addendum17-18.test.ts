/**
 * Integration tests for Addendum 17 (26-kind Material Management Center) and Addendum 18 (Platform
 * Integration Registry, project enable/disable with referrers refusal, and version upgrade offer
 * apply + undo) in `@migaia/part-service`.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { CONSOLE, Harness, key } from './identity/harness.ts'

/** Open catalog harnesses closed after each test. */
const open: Harness[] = []

afterEach(async () => {
  for (const h of open.splice(0)) await h.close()
})

/** Encodes UTF-8 string as base64 for `PUT .../tree`. */
function b64(text: string): string {
  return Buffer.from(text, 'utf8').toString('base64')
}

describe('Addendum 17 & 18 catalog endpoints: Material Center + Integration Registry', () => {
  it('lists all 26 taxonomy kinds, enables ECharts, refuses disable when referenced, and applies/undoes platform upgrade offers', async () => {
    const h = await Harness.open({ catalogFacts: true, dev: true })
    open.push(h)
    const owner = await h.signup('owner@example.com', 'Owner')
    const ws = await h.call(
      'org.createWorkspace',
      { idempotencyKey: key(), id: 'shop', title: 'Shop' },
      { session: owner.session, tenant: owner.id }
    )
    expect(ws.status).toBe(200)
    const proj = await h.call(
      'org.createProject',
      { idempotencyKey: key(), id: 'bi', title: 'BI App', preset: 'ecommerce-admin' },
      { session: owner.session, tenant: owner.id, workspace: 'shop' }
    )
    expect(proj.status).toBe(200)

    const base = `/t/${owner.id}/w/shop/p/bi`

    // 1. Platform integration registry returns exact lockfile versions.
    const platRes = await h.request('GET', '/platform/integrations', undefined, {
      session: owner.session
    })
    expect(platRes.status).toBe(200)
    const platItems = (
      platRes.body as {
        readonly items: readonly {
          readonly id: string
          readonly packages: Record<string, string>
        }[]
      }
    ).items
    expect(platItems.find((i) => i.id === 'echarts')?.packages.echarts).toBe('6.1.0')
    expect(platItems.find((i) => i.id === 'three')?.packages.three).toBe('0.187.0')

    // 2. Material Center lists all 26 taxonomy kinds and project units + detail with source & contract.
    const mcRes = await h.request('GET', `${base}/material-center`, undefined, {
      session: owner.session
    })
    expect(mcRes.status).toBe(200)
    const mc = mcRes.body as {
      readonly taxonomy: readonly { readonly id: string }[]
      readonly items: readonly { readonly address: string; readonly kind: string }[]
    }
    expect(mc.taxonomy).toHaveLength(26)
    expect(mc.items.some((i) => i.address === 'store:orders-state')).toBe(true)
    // Part items carry their major and how many usages are still on an older major.
    expect(
      mc.items.find((i) => i.kind === 'part') as
        | { major?: number; outdatedUsages?: number }
        | undefined
    ).toMatchObject({ major: 1, outdatedUsages: 0 })

    const detailRes = await h.request(
      'GET',
      `${base}/material-center/detail?address=${encodeURIComponent('store:orders-state')}`,
      undefined,
      { session: owner.session }
    )
    expect(detailRes.status).toBe(200)
    const detail = detailRes.body as {
      readonly node: { readonly id: string }
      readonly source: string | null
      readonly contract: { readonly kind: string } | null
    }
    expect(detail.node.id).toBe('store:orders-state')
    expect(detail.source).toContain('defineStore')
    expect(detail.contract?.kind).toBe('store')

    // 3. Enable ECharts on project -> updates part.config.ts & derived package.json gains echarts@6.1.0.
    const enableRes = await h.request(
      'POST',
      `${base}/integrations`,
      { action: 'enable', integration: 'echarts' },
      { session: owner.session, origin: CONSOLE }
    )
    expect(enableRes.status).toBe(200)
    const enabledBody = enableRes.body as {
      readonly rev: number
      readonly derivedPackageJson: { readonly dependencies: Record<string, string> }
    }
    expect(enabledBody.derivedPackageJson.dependencies.echarts).toBe('6.1.0')

    // 4. Add a part importing `echarts`, then try to disable ECharts -> refused with referrers listed!
    const pushChart = await h.request(
      'PUT',
      `${base}/tree`,
      {
        base: enabledBody.rev,
        changes: [
          {
            path: 'parts/sales-chart/index.tsx',
            bytesBase64: b64(
              [
                "import { definePart } from '@migaia/part-host'",
                "import * as echarts from 'echarts'",
                "export default definePart({ component: 'SalesChart', props: {}, events: [] })",
                'export function SalesChart() { return <div data-ok={String(Boolean(echarts))} /> }'
              ].join('\n')
            )
          }
        ]
      },
      { session: owner.session, origin: CONSOLE }
    )
    expect(pushChart.status).toBe(200)

    const disableRes = await h.request(
      'POST',
      `${base}/integrations`,
      { action: 'disable', integration: 'echarts' },
      { session: owner.session, origin: CONSOLE }
    )
    expect(disableRes.status).toBe(422)
    expect(JSON.stringify(disableRes.body)).toContain('part:sales-chart')

    // 5. Update platform version of ECharts to 6.2.0 -> project shows upgrade offer, apply & undo!
    const bumpRes = await h.request(
      'PUT',
      '/platform/integrations/echarts',
      { packages: { echarts: '6.2.0' }, releaseNotes: 'Patch release' },
      { session: owner.session, origin: CONSOLE }
    )
    expect(bumpRes.status).toBe(200)

    const projIntRes = await h.request('GET', `${base}/integrations`, undefined, {
      session: owner.session
    })
    expect(projIntRes.status).toBe(200)
    const offers = (
      projIntRes.body as {
        readonly upgradeOffers: readonly {
          readonly integrationId: string
          readonly diffLines: readonly string[]
        }[]
      }
    ).upgradeOffers
    expect(offers.some((o) => o.integrationId === 'echarts')).toBe(true)

    const applyRes = await h.request(
      'POST',
      `${base}/integrations`,
      { action: 'upgrade', integration: 'echarts' },
      { session: owner.session, origin: CONSOLE }
    )
    expect(applyRes.status).toBe(200)
    expect(
      (
        applyRes.body as {
          readonly derivedPackageJson: { readonly dependencies: Record<string, string> }
        }
      ).derivedPackageJson.dependencies.echarts
    ).toBe('6.2.0')

    const undoRes = await h.request(
      'POST',
      `${base}/integrations`,
      { action: 'undoUpgrade', integration: 'echarts' },
      { session: owner.session, origin: CONSOLE }
    )
    expect(undoRes.status).toBe(200)
    expect(
      (
        undoRes.body as {
          readonly derivedPackageJson: { readonly dependencies: Record<string, string> }
        }
      ).derivedPackageJson.dependencies.echarts
    ).toBe('6.1.0')
  })
})
