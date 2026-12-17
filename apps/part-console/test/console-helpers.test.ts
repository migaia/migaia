/**
 * Focused regression tests for Console metadata helpers and derives:
 *
 * - Link Local Folder dialog (supported formats only, signed-in email populated, readable preview);
 * - Project Map inspector contract row & edge kind localization (`path` -> localized label in zh/en);
 * - Materials tokens derive (Chinese message column follows the normalised locale);
 * - Build ids (builds made in the same second still get distinct short ids).
 */
import { describe, expect, it, vi } from 'vitest'
import { computeHomeView } from '../metadata/derives/home-view.ts'
import { computeWorkspaceView } from '../metadata/derives/workspace-view.ts'
import { computeBuildsAuditView } from '../metadata/derives/builds-audit-view.ts'
import { computeProjectView } from '../metadata/derives/project-view.ts'
import { buildShellCrumbs } from '../metadata/helpers/shell-crumbs.ts'
import { runCopyTokenName } from '../metadata/effects/copy-token-name.ts'
import { runValidateCopy } from '../metadata/effects/validate-copy.ts'
import { computeMaterialsIntegrationsView } from '../metadata/derives/materials-integrations-view.ts'
import { computeProjectMapView } from '../metadata/derives/project-map-view.ts'
import { computeShellNavView } from '../metadata/derives/shell-nav-view.ts'
import { computeMaterialsTokensView } from '../metadata/derives/materials-tokens-view.ts'
import { computeProjectDialogsView } from '../metadata/derives/project-dialogs-view.ts'
import { bcp47Locale } from '../metadata/helpers/format.ts'
import { buildContractRows } from '../metadata/helpers/map-contract.ts'
import { buildMapRelations } from '../metadata/helpers/map-relations.ts'
import { CONSOLE_DEFAULT_LOCALE } from '../metadata/helpers/preferences.ts'
import { buildLinkPreview } from '../metadata/helpers/project-chrome.ts'
import { tConsole } from '../metadata/messages/console.ts'
import { ConsoleServer } from '../src/server.ts'

describe('console metadata helper and derive regressions', () => {
  it('offers only config.ts and config.json in Link Local Folder and populates user email from catalog.me', () => {
    /** Dialog derive output simulating cookie-backed sign-in where email lives on `catalog.me`. */
    const view = computeProjectDialogsView({
      session: {
        locale: 'zh',
        activeTenant: 'acme',
        activeWorkspace: 'shop',
        activeProject: 'orders',
        userId: '',
        email: ''
      },
      ui: {
        linkLocalDir: './apps/orders',
        linkLocalMetaDir: './metadata',
        linkLocalFormat: 'ts'
      },
      catalog: {
        me: {
          output: {
            user: { id: 'usr_123', email: 'lin@example.com', displayName: 'Lin Wei' },
            tenants: [{ id: 'acme', name: 'Acme Studio', role: 'owner' }]
          }
        }
      }
    })

    expect(view.linkFormatOptions).toEqual([
      { id: 'ts', label: 'config.ts' },
      { id: 'json', label: 'config.json' }
    ])
    expect(view.linkFormatOptions.map((o) => String(o.id))).not.toContain('yaml')
    expect(view.linkConfigPreview.startsWith('export default {')).toBe(true)
    expect(view.linkConfigPreview.endsWith('} as const')).toBe(true)
    expect(view.linkConfigPreview).toContain('"email": "lin@example.com"')
    expect(view.linkConfigPreview).toContain('"id": "usr_123"')

    /** Switching format to JSON emits formatted JSON; unsupported `yaml` falls back to `ts`. */
    const jsonPreview = buildLinkPreview(
      'acme',
      'shop',
      'orders',
      {},
      { linkLocalFormat: 'json' },
      { output: { user: { id: 'usr_123', email: 'lin@example.com' } } }
    )
    expect(jsonPreview.linkConfigPreview.startsWith('{')).toBe(true)
    expect(JSON.parse(jsonPreview.linkConfigPreview).user.email).toBe('lin@example.com')

    const yamlFallback = buildLinkPreview('acme', 'shop', 'orders', {}, { linkLocalFormat: 'yaml' })
    expect(yamlFallback.linkCommandText).toContain('--format ts')
    expect(yamlFallback.linkConfigPreview.startsWith('export default {')).toBe(true)
  })

  it('localizes map contract row labels (including path) and edge kinds through the message catalog', () => {
    /** Contract rows projected in Chinese. */
    const zhRows = buildContractRows(
      { path: '/workspace/packages/orders/stores/filter.ts', route: '/orders', slots: ['body'] },
      'zh'
    )
    expect(zhRows).toEqual([
      { id: 'path', label: '文件路径', value: 'orders/stores/filter.ts' },
      { id: 'route', label: '路由', value: '/orders' },
      { id: 'slots', label: '插槽', value: 'body' }
    ])

    /** Contract rows projected in English. */
    const enRows = buildContractRows({ path: 'stores/filter.ts' }, 'en')
    expect(enRows).toEqual([{ id: 'path', label: 'Path', value: 'stores/filter.ts' }])

    /** Relations projected in Chinese and English with zero hardcoded edge-kind conditionals. */
    const graph = {
      nodes: [
        { id: 'page:orders', kind: 'page', label: '订单管理' },
        { id: 'store:filter', kind: 'store', label: '筛选条件' }
      ],
      edges: [{ from: 'page:orders', to: 'store:filter', kind: 'reads' }]
    }
    const nodeById = new Map(graph.nodes.map((n) => [n.id, n]))
    const zhRels = buildMapRelations(
      graph,
      nodeById,
      'store:filter',
      { path: 'stores/filter.ts' },
      'zh'
    )
    expect(zhRels.contractRows[0]?.label).toBe('文件路径')
    expect(zhRels.incoming[0]?.edgeKind).toBe('读取')

    const enRels = buildMapRelations(
      graph,
      nodeById,
      'store:filter',
      { path: 'stores/filter.ts' },
      'en'
    )
    expect(enRels.contractRows[0]?.label).toBe('Path')
    expect(enRels.incoming[0]?.edgeKind).toBe('reads')
  })

  it('shows the Chinese message column for every locale except English', () => {
    const zhView = computeMaterialsTokensView({ session: { locale: 'zh' }, catalog: {} })
    const enView = computeMaterialsTokensView({ session: { locale: 'en' }, catalog: {} })
    const fallbackView = computeMaterialsTokensView({ session: {}, catalog: {} })
    const bcpEnView = computeMaterialsTokensView({ session: { locale: 'en-US' }, catalog: {} })
    expect(CONSOLE_DEFAULT_LOCALE).toBe('zh')
    expect(
      [zhView, enView, fallbackView, bcpEnView].map((view) => [
        view.messageMatrixShowZh,
        'messageMatrixLocale' in view
      ])
    ).toEqual([
      [true, false],
      [false, false],
      [true, false],
      [false, false]
    ])
    expect(bcp47Locale('')).toBe('zh-CN')
    expect(bcp47Locale('zh-Hans')).toBe('zh-CN')
    expect(bcp47Locale('en-GB')).toBe('en-US')
    expect(tConsole('', 'app.brand')).toBe('天枢')
    expect(tConsole('en-US', 'app.brand')).toBe('Tianshu')
  })

  it('serves shared Vite HMR HTML and scoped theme CSS in dev mode without /__dev/version polling', async () => {
    /** Dev console server wired to an unused catalog origin for asset-route verification. */
    const server = new ConsoleServer({
      service: 'http://127.0.0.1:1',
      appClient: 'dev-test-client',
      dev: true
    })
    const url = await server.start(0)
    try {
      const htmlRes = await fetch(`${url}login`)
      expect(htmlRes.status).toBe(200)
      const html = await htmlRes.text()
      expect(html).toContain('/@vite/client')
      expect(html).toContain('/_console_entry.tsx')
      expect(html).not.toContain('/__dev/version')

      const themeRes = await fetch(`${url}generated/migaia/part-console/theme.css`)
      expect(themeRes.status).toBe(200)
      const themeModule = await themeRes.text()
      expect(themeModule).toMatch(/:root\[data-theme=['"\\]+dark/)
      expect(themeModule).toMatch(/:root\[data-theme=['"\\]+light/)

      const versionRes = await fetch(`${url}__dev/version`)
      expect(versionRes.headers.get('content-type') ?? '').not.toContain('application/json')
    } finally {
      await server.stop()
    }
  }, 30_000)

  it('reports activity presence and keeps zero stat values visible as text', () => {
    /** Home view over an empty catalog. */
    const empty = computeHomeView({ session: {}, ui: {}, catalog: {}, forms: {} })
    /** Home view over one audit record. */
    const busy = computeHomeView({
      session: {},
      ui: {},
      catalog: { audit: [{ id: 'a1', action: 'create' }] },
      forms: {}
    })
    expect([empty.hasActivity, busy.hasActivity]).toEqual([false, true])
    expect(empty.stats.map((stat) => stat.value)).toEqual(['0', '0', '0', '0'])
    expect(
      [{}, { audit: [{ id: 'a1', action: 'create' }] }].map(
        (catalog) => computeWorkspaceView({ session: {}, ui: {}, catalog }).hasRecentActivity
      )
    ).toEqual([false, true])
  })

  it('names the personal organization in the UI language and says when a copy target has no workspace', async () => {
    /** Copy dialog of a Demo project, for a user whose organizations have no workspace yet. */
    const view = computeProjectDialogsView({
      session: { locale: 'en', activeTenant: 'demo-t', activeWorkspace: 'acme' },
      ui: {},
      catalog: {
        me: {
          output: {
            user: { id: 'u1', displayName: 'Lin' },
            tenants: [
              { id: 'p1', name: 'Lin 的空间', kind: 'personal', role: 'owner' },
              { id: 't1', name: 'Lin Org', kind: 'team', role: 'owner' },
              { id: 'demo-t', name: 'Demo', role: 'viewer' }
            ]
          }
        },
        copyTargetWorkspaces: []
      }
    })
    expect(view.copyTenantOptions.map((o) => o.label)).toEqual(["Lin's space", 'Lin Org'])
    expect(view.copyWorkspaceEmpty).toBe(true)
    /** Store doubles the copy validation writes to. */
    const ui = new Map<string, unknown>()
    await runValidateCopy({
      stores: {
        session: { get: () => ({ locale: 'en' }), setField: () => {} },
        ui: {
          get: () => Object.fromEntries(ui),
          setField: (k: string, v: unknown) => ui.set(k, v)
        },
        forms: {
          get: () => ({ copyTargetTitle: 'Orders Copy', copyTargetWorkspace: '' }),
          setField: () => {}
        }
      }
    } as unknown as Parameters<typeof runValidateCopy>[0])
    expect(ui.get('dialogWorkspaceError')).toBe(tConsole('en', 'project.copyNoWorkspace'))
    expect(ui.get('dialogSlugError') ?? '').toBe('')
  })

  it("never offers the source organization's workspaces for another target", () => {
    /** Copy dialog of an own project, the target organization listing no workspace. */
    const view = computeProjectDialogsView({
      session: { locale: 'en', activeTenant: 't1', activeWorkspace: 'shop' },
      ui: {},
      catalog: {
        me: {
          output: {
            user: { id: 'u1', displayName: 'Lin' },
            tenants: [
              { id: 't1', name: 'Lin Org', kind: 'team', role: 'owner' },
              { id: 't2', name: 'Other Org', kind: 'team', role: 'owner' }
            ]
          }
        },
        workspaces: [{ id: 'shop', title: 'Shop' }],
        copyTargetWorkspaces: []
      }
    })
    expect([view.copyWorkspaceOptions, view.copyWorkspaceEmpty]).toEqual([[], true])
  })

  it('lists accepted changes as recent activity, without refusals or editor ticket exchanges', () => {
    /** Audit page with a refused read, an unlisted command and a publish. */
    const audit = [
      {
        id: 'a1',
        command: 'audit.list',
        action: 'command',
        outcome: 'rejected',
        workspace: 'shop'
      },
      { id: 'a2', command: 'editor.redeem', action: 'command', outcome: 'ok', workspace: 'shop' },
      {
        id: 'a3',
        command: 'delivery.publish',
        action: 'publish',
        outcome: 'ok',
        workspace: 'shop'
      },
      { id: 'a4', command: 'asset.delete', action: 'command', outcome: 'ok', workspace: 'shop' }
    ]
    expect(
      computeHomeView({ session: {}, ui: {}, catalog: { audit }, forms: {} }).activity.map(
        (item) => item.id
      )
    ).toEqual(['a3', 'a4'])
    expect(
      computeWorkspaceView({
        session: { activeWorkspace: 'shop' },
        ui: {},
        catalog: { audit }
      }).recentActivity.map((item) => item.id)
    ).toEqual(['a3', 'a4'])
  })

  it('builds breadcrumb rows as plain data with an href on every followable crumb', () => {
    /** Crumbs for a project page. */
    const crumbs = buildShellCrumbs(
      'acme',
      'Acme',
      '/t/acme',
      'ws',
      'orders',
      '/t/acme/w/ws/p/orders',
      'WS',
      'Orders',
      'en'
    )
    expect(
      crumbs.flatMap((crumb) => Object.values(crumb).filter((v) => typeof v === 'function'))
    ).toEqual([])
    expect(crumbs.map((crumb) => [crumb.id, crumb.href, crumb.current === true])).toEqual([
      ['tenant', '/t/acme', false],
      ['workspace', '/t/acme/w/ws', false],
      ['project', '/t/acme/w/ws/p/orders', true]
    ])
  })

  it('ends a workspace page breadcrumb with the page, not the workspace', () => {
    for (const [path, label] of [
      ['/t/acme/w/ws/presets', 'Presets'],
      ['/t/acme/w/ws/governance', 'Material Center']
    ] as const) {
      /** Crumbs for the workspace page. */
      const crumbs = buildShellCrumbs('acme', 'Acme', '/t/acme', 'ws', '', path, 'WS', '', 'en')
      expect(
        crumbs.map((crumb) => [crumb.label, crumb.current === true]),
        path
      ).toEqual([
        ['Acme ▾', false],
        ['WS ▾', false],
        [label, true]
      ])
    }
  })

  it('flags labelled token rows and whether the message matrix shows Chinese', () => {
    /** Tokens view with one labelled and one bare token. */
    const view = computeMaterialsTokensView({
      session: { locale: 'en' },
      catalog: {
        materialCenter: {
          themeTokens: [
            { name: '--accent', dark: '#000', light: '#fff' },
            { name: '--x-custom', dark: '#111', light: '#eee' }
          ]
        }
      }
    })
    expect(
      view.tokenSwatchRows.map((row) => [row.name, row.labelled === (row.label !== row.name)])
    ).toEqual([
      ['--accent', true],
      ['--x-custom', true]
    ])
    expect(
      ['zh', 'en'].map(
        (locale) =>
          computeMaterialsTokensView({ session: { locale }, catalog: {} }).messageMatrixShowZh
      )
    ).toEqual([true, false])
  })

  it('copies a token name to the clipboard without a status toast', async () => {
    /** Clipboard writes. */
    const writes: string[] = []
    vi.stubGlobal('navigator', {
      clipboard: { writeText: async (text: string) => writes.push(text) }
    })
    /** Session fields written by the effect. */
    const session: Record<string, unknown> = {}
    await runCopyTokenName({
      detail: { value: '--accent' },
      stores: {
        session: {
          get: () => session,
          setField: (key: string, value: unknown) => {
            session[key] = value
          }
        }
      }
    } as never)
    vi.unstubAllGlobals()
    expect([writes, session]).toEqual([['--accent'], {}])
  })

  it('gives each integration card a category and version meta line', () => {
    /** Integrations view over one versioned and one bare platform integration. */
    const view = computeMaterialsIntegrationsView({
      session: { locale: 'en' },
      catalog: {
        platformIntegrations: {
          items: [
            { id: 'charts', name: 'Charts', category: 'library', version: '2.0.0', enabled: true },
            { id: 'bare' }
          ]
        }
      }
    })
    expect(view.integrationCards.map((card) => card.meta)).toEqual(['library · 2.0.0', 'platform'])
  })

  it('keeps kind filtering in the filter rows, not in empty toolbar chips', () => {
    /** Map view over an empty project map. */
    const view = computeProjectMapView({ session: { locale: 'en' }, ui: {}, catalog: {} })
    expect(['kindChips' in view, view.kindFilterRows[0]?.id]).toEqual([false, 'all'])
  })

  it('gives the rail tenant switch an avatar letter and no unused workspace tree', () => {
    /** Shell nav over an empty session, which shows the no-workspace title. */
    const view = computeShellNavView({ session: { locale: 'en' }, ui: {}, catalog: {} })
    expect([
      'railWorkspaces' in view,
      view.railTenantAvatar,
      view.railTenantAvatar === view.workspaceSwitcherTitle.trim().slice(0, 1)
    ]).toEqual([false, view.workspaceSwitcherTitle.trim().slice(0, 1) || 'T', true])
  })

  it('tells apart builds made in the same second by their short ids', () => {
    /** Two catalog builds whose ids share the epoch-ms prefix and differ only in the random tail. */
    const builds = [
      { id: 'b-1764950400123-1a2b3c4d', status: 'succeeded' },
      { id: 'b-1764950400123-9f8e7d6c', status: 'succeeded' }
    ]
    /** Builds table rows for those builds. */
    const rows = computeBuildsAuditView({ session: {}, ui: {}, catalog: { builds } }).buildRows
    expect(rows.map((r) => r.shortId)).toEqual(['#1a2b3c4d', '#9f8e7d6c'])
    /** Project home over the same builds; its latest build label must name the newest one. */
    const home = computeProjectView({ session: {}, catalog: { builds } })
    expect(JSON.stringify(home)).toMatch(/#(1a2b3c4d|9f8e7d6c)/)
    expect(JSON.stringify(home)).not.toContain('#b-176495')
  })
})
