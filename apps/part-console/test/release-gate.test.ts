/**
 * When a policy holds the staged build back from production, the builds page says what is missing
 * and which policy asks for it, the promote button waits, and the approval is asked for and decided
 * there.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { computeReleaseGateView } from '../metadata/derives/release-gate-view.ts'
import { runApprovalOpen } from '../metadata/effects/approval-open.ts'
import { runApprovalSend } from '../metadata/effects/approval-send.ts'
import { localizeCatalogError } from '../metadata/helpers/error-messages.ts'
import { fetchBuilds } from '../metadata/resources/delivery.ts'
import { readComposed } from './composed-metadata.ts'

/** Build on staging. */
const STAGED = 'b-2-aaaaaaaa'

/** Session of `me` in project `site`. */
const SESSION = {
  locale: 'zh',
  userId: 'me',
  activeTenant: 'acme',
  activeWorkspace: 'shop',
  activeProject: 'site'
}

/** Refusal of a missing approval. */
const NEEDED = { code: 'approvalNeeded', policy: '发布规范' }

/** An open request of `by`. */
function request(by: string, status = 'requested') {
  return {
    status,
    requestedBy: by,
    requestedByName: '小李',
    requestedAt: '2026-12-18T00:00:00.000Z',
    note: '上新活动'
  }
}

/** Gate view of the staged build with `gate`. */
function viewOf(gate: Readonly<Record<string, unknown>>, envs = ['staging'], ui = {}) {
  return computeReleaseGateView({
    session: SESSION,
    ui,
    catalog: { builds: [{ id: STAGED, status: 'succeeded', envs, gate }] }
  })
}

/** Store with the `get`/`setField` surface effects use. */
function storeOf(initial: Readonly<Record<string, unknown>>) {
  let state: Record<string, unknown> = { ...initial }
  return {
    get: () => state,
    setField: (key: string, value: unknown) => {
      state = { ...state, [key]: value }
    }
  }
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('release gate', () => {
  it('comes with the build list', async () => {
    const gate = {
      env: 'prod',
      blockers: { [STAGED]: [NEEDED] },
      approvals: { [STAGED]: request('me') },
      canDecide: true
    }
    vi.stubGlobal(
      'fetch',
      async () =>
        new Response(
          JSON.stringify({ ok: true, output: { builds: [{ id: STAGED }], envs: {}, gate } })
        )
    )
    expect(await fetchBuilds({ tenant: 'acme', workspace: 'shop', project: 'site' })).toEqual([
      {
        id: STAGED,
        envs: [],
        gate: { blockers: [NEEDED], approval: request('me'), canDecide: true }
      }
    ])
  })

  it('names every reason with its policy and holds the promote button', () => {
    const view = viewOf({
      blockers: [
        {
          code: 'checkFailed',
          check: 'latestRevision',
          title: { zh: '构建的是最新内容', en: 'Latest' },
          policy: '发布规范'
        },
        NEEDED
      ],
      canDecide: false
    })
    expect(view.isShown).toBe(true)
    expect(view.isBlocked).toBe(true)
    expect(view.reasons).toHaveLength(2)
    expect(view.reasons[0]?.text).toContain('构建的是最新内容')
    expect(view.reasons[0]?.policy).toContain('发布规范')
    expect(view.canRequest).toBe(true)
    expect(view.canDecide).toBe(false)
  })

  it('lets another administrator decide, not the one who asked', () => {
    const pending = [{ code: 'approvalPending', policy: '发布规范' }]
    const other = viewOf({ blockers: pending, approval: request('li'), canDecide: true })
    expect(other.canDecide).toBe(true)
    expect(other.canRequest).toBe(false)
    expect(other.approvalLine).toContain('小李')
    expect(other.approvalLine).toContain('上新活动')
    expect(viewOf({ blockers: pending, approval: request('me'), canDecide: true }).canDecide).toBe(
      false
    )
  })

  it('knows the one who asked after a reload, from the loaded user record', () => {
    /** Whether `user` may decide the request of `me`. */
    const canDecide = (user: string) =>
      computeReleaseGateView({
        session: { ...SESSION, userId: '' },
        ui: {},
        catalog: {
          me: user === '' ? null : { user: { id: user } },
          builds: [
            {
              id: STAGED,
              status: 'succeeded',
              envs: ['staging'],
              gate: {
                blockers: [{ code: 'approvalPending' }],
                approval: request('me'),
                canDecide: true
              }
            }
          ]
        }
      }).canDecide
    expect(canDecide('me')).toBe(false)
    expect(canDecide('')).toBe(false)
    expect(canDecide('li')).toBe(true)
  })

  it('says when the approval is given, and nothing without a policy or after the release', () => {
    const approved = { ...request('me', 'approved'), decidedByName: '老王' }
    const ready = viewOf({ blockers: [], approval: approved, canDecide: false })
    expect(ready.isShown).toBe(true)
    expect(ready.isBlocked).toBe(false)
    expect(ready.approvalLine).toContain('老王')
    expect(viewOf({ blockers: [], canDecide: true }).isShown).toBe(false)
    expect(
      viewOf({ blockers: [], approval: approved, canDecide: false }, ['staging', 'prod']).isShown
    ).toBe(false)
  })

  it('guards the promote button of the builds page', () => {
    const page = JSON.stringify(
      JSON.parse(readComposed(new URL('../metadata/pages/builds-envs.json', import.meta.url)))
    )
    expect(page).toContain('release-gate-panel')
    expect(page).toContain('release-approval-dialog')
    expect(page).toMatch(/builds-promote-btn.*"release-gate-view","select":"cannotPromote"/)
  })
})

describe('approval dialog', () => {
  it('sends the request and each decision with the note', async () => {
    const sent: { path: string; payload: Readonly<Record<string, unknown>> }[] = []
    for (const mode of ['request', 'approve', 'reject']) {
      const ui = storeOf({ approvalNote: 'old', approvalError: 'old' })
      const stores = {
        ui,
        session: storeOf(SESSION),
        catalog: storeOf({ builds: [{ id: STAGED, status: 'succeeded', envs: ['staging'] }] })
      }
      await runApprovalOpen({ detail: { mode }, stores })
      expect(ui.get()).toMatchObject({ approvalOpen: true, approvalNote: '', approvalError: '' })
      ui.setField('approvalNote', ' 看过了 ')
      await runApprovalSend({
        stores,
        resources: {
          catalog: {
            mutate: async (call) => {
              sent.push(call)
              return { ok: true }
            }
          }
        }
      })
      expect(ui.get().approvalOpen).toBe(false)
    }
    const base = { project: 'site', env: 'prod', buildId: STAGED, note: '看过了' }
    expect(sent).toEqual([
      { path: '/api/t/acme/w/shop/cmd/delivery.requestApproval', payload: base },
      {
        path: '/api/t/acme/w/shop/cmd/delivery.decideApproval',
        payload: { ...base, approved: true }
      },
      {
        path: '/api/t/acme/w/shop/cmd/delivery.decideApproval',
        payload: { ...base, approved: false }
      }
    ])
  })

  it('keeps a refusal in the dialog', async () => {
    const ui = storeOf({ approvalOpen: true, approvalMode: 'approve', approvalNote: '' })
    await runApprovalSend({
      stores: {
        ui,
        session: storeOf(SESSION),
        catalog: storeOf({ builds: [{ id: STAGED, status: 'succeeded', envs: ['staging'] }] })
      },
      resources: {
        catalog: {
          mutate: async () => ({
            ok: false,
            status: 403,
            error: { code: 'POLICY_REFUSED' },
            blockers: [{ code: 'ownRequest' }]
          })
        }
      }
    })
    expect(ui.get().approvalOpen).toBe(true)
    expect(ui.get().approvalError).toMatch(/自己/)
    expect(ui.get().approvalBusy).toBe(false)
  })
})

describe('policy refusals elsewhere', () => {
  it('say what is refused and by which policy', () => {
    const text = localizeCatalogError(
      {
        ok: false,
        status: 403,
        error: { code: 'POLICY_REFUSED', message: 'a policy above the project forbids this' },
        blockers: [
          {
            code: 'pluginNotAllowed',
            plugin: 'store-jotai',
            title: { zh: '乙状态', en: 'Jotai' },
            policy: '插件规范'
          }
        ]
      },
      'zh'
    )
    expect(text).toContain('乙状态')
    expect(text).toContain('插件规范')
  })
})
