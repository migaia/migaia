import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { parseArgs } from '../src/args.ts'
import { hashBytesHex } from '../src/sync/index.ts'
import {
  computeMetadataSyncStatuses,
  linkCommand,
  loadWorkspaceConfig,
  MetadataSyncState,
  redeemLinkCode,
  statusCommand
} from '../src/sync/workspace-config.ts'

/** Temporary workspace directories cleaned up after each test. */
const temps: string[] = []

afterEach(() => {
  vi.restoreAllMocks()
  while (temps.length > 0) {
    /** Temporary directory being removed. */
    const dir = temps.pop()
    if (dir !== undefined) rmSync(dir, { recursive: true, force: true })
  }
})

/** Creates an isolated temporary workspace root. */
function createTempWorkspace(): string {
  /** Temporary workspace directory. */
  const dir = mkdtempSync(join(tmpdir(), 'partom-link-sync-'))
  temps.push(dir)
  return dir
}

/** Creates a mock fetch handler for `POST /link/redeem` with single-use and expiry semantics. */
function createMockRedeemFetch(
  codes: Map<
    string,
    {
      readonly org: string
      readonly workspace: string
      readonly project: string
      readonly expired?: boolean
      consumed: boolean
    }
  >
): typeof fetch {
  return (async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    if (!url.endsWith('/link/redeem') || init?.method !== 'POST') {
      return new Response(JSON.stringify({ ok: false, code: 'NOT_FOUND' }), { status: 404 })
    }
    const body = JSON.parse(String(init.body ?? '{}')) as { readonly code?: string }
    const entry = body.code !== undefined ? codes.get(body.code) : undefined
    if (entry === undefined || entry.expired === true) {
      return new Response(
        JSON.stringify({
          ok: false,
          code: 'LINK_CODE_EXPIRED',
          message: 'Link code is missing or expired'
        }),
        { status: 410, headers: { 'content-type': 'application/json' } }
      )
    }
    if (entry.consumed) {
      return new Response(
        JSON.stringify({
          ok: false,
          code: 'LINK_CODE_CONSUMED',
          message: 'Link code has already been redeemed'
        }),
        { status: 409, headers: { 'content-type': 'application/json' } }
      )
    }
    entry.consumed = true
    return new Response(
      JSON.stringify({
        ok: true,
        org: entry.org,
        workspace: entry.workspace,
        project: entry.project,
        expiresAt: '2026-11-30T00:00:00Z'
      }),
      { status: 200, headers: { 'content-type': 'application/json' } }
    )
  }) as typeof fetch
}

describe('partom link --code redemption and one-time error handling', () => {
  it('redeems a valid link code, writes .partom/config.json and part.project.json, and rejects reuse or expiry', async () => {
    const wsRoot = createTempWorkspace()
    const metaDir = join(wsRoot, 'metadata')
    mkdirSync(join(metaDir, 'models'), { recursive: true })
    writeFileSync(join(metaDir, 'models', 'order.ts'), 'export default {}\n', 'utf8')

    /** In-memory link code registry backing the mock fetch. */
    const codes = new Map([
      [
        'code-valid-1',
        { org: 'org-acme', workspace: 'ws-shop', project: 'orders-web', consumed: false }
      ],
      [
        'code-expired-1',
        {
          org: 'org-acme',
          workspace: 'ws-shop',
          project: 'orders-web',
          expired: true,
          consumed: false
        }
      ]
    ])
    const mockFetch = createMockRedeemFetch(codes)
    const logged: string[] = []
    vi.spyOn(console, 'log').mockImplementation((msg: unknown) => {
      logged.push(String(msg))
    })

    const exit = await linkCommand(
      parseArgs([
        'link',
        '--root',
        wsRoot,
        '--service',
        'http://127.0.0.1:5173',
        '--code',
        'code-valid-1',
        '--format',
        'json'
      ]),
      mockFetch
    )
    expect(exit).toBe(0)
    expect(logged.length).toBe(1)
    const output = JSON.parse(logged[0]!) as {
      readonly ok: boolean
      readonly configPath: string
      readonly org: string
      readonly workspace: string
      readonly project: string
      readonly bindingsCount: number
      readonly syncStatuses: readonly { readonly kind: string; readonly status: string }[]
    }
    expect(output.ok).toBe(true)
    expect(output.org).toBe('org-acme')
    expect(output.workspace).toBe('ws-shop')
    expect(output.project).toBe('orders-web')
    expect(output.bindingsCount).toBe(1)
    expect(output.syncStatuses[0]?.status).toBe(MetadataSyncState.untracked)

    const loaded = await loadWorkspaceConfig(wsRoot)
    expect(loaded.config.user.credentialRef).toBe('env:PARTOM_TOKEN')
    expect(existsSync(join(wsRoot, 'part.project.json'))).toBe(true)
    const manifest = JSON.parse(readFileSync(join(wsRoot, 'part.project.json'), 'utf8')) as {
      readonly org: string
      readonly workspace: string
      readonly project: string
    }
    expect(manifest).toEqual({ org: 'org-acme', workspace: 'ws-shop', project: 'orders-web' })

    // Reusing the same code fails with LINK_CODE_CONSUMED.
    let consumedErr: unknown
    try {
      await redeemLinkCode('http://127.0.0.1:5173', 'code-valid-1', mockFetch)
    } catch (err) {
      consumedErr = err
    }
    expect((consumedErr as { readonly code?: string })?.code).toBe('LINK_CODE_CONSUMED')

    // An expired code fails with LINK_CODE_EXPIRED.
    let expiredErr: unknown
    try {
      await redeemLinkCode('http://127.0.0.1:5173', 'code-expired-1', mockFetch)
    } catch (err) {
      expiredErr = err
    }
    expect((expiredErr as { readonly code?: string })?.code).toBe('LINK_CODE_EXPIRED')
  })
})

describe('19-kind metadata sync status and partom status command', () => {
  it('classifies synced, local-modified, and untracked files across metadata kinds in O(n)', async () => {
    const wsRoot = createTempWorkspace()
    const metaDir = join(wsRoot, 'metadata')
    mkdirSync(join(metaDir, 'models'), { recursive: true })
    mkdirSync(join(metaDir, 'stores'), { recursive: true })
    mkdirSync(join(metaDir, 'themes'), { recursive: true })
    mkdirSync(join(wsRoot, '.partom-sync'), { recursive: true })

    const syncedContent = 'export default defineModel({ fields: {} })\n'
    const modifiedOriginal = 'export default defineStore({ initial: "a" })\n'
    const modifiedCurrent = 'export default defineStore({ initial: "b" })\n'
    const untrackedContent = 'export default defineTheme({ default: "dark", tokens: {} })\n'

    writeFileSync(join(metaDir, 'models', 'customer.ts'), syncedContent, 'utf8')
    writeFileSync(join(metaDir, 'stores', 'cart.ts'), modifiedCurrent, 'utf8')
    writeFileSync(join(metaDir, 'themes', 'brand.ts'), untrackedContent, 'utf8')

    writeFileSync(
      join(wsRoot, '.partom-sync', 'state.json'),
      JSON.stringify(
        {
          rev: 3,
          files: {
            'metadata/models/customer.ts': {
              hash: hashBytesHex(Buffer.from(syncedContent, 'utf8'))
            },
            'metadata/stores/cart.ts': {
              hash: hashBytesHex(Buffer.from(modifiedOriginal, 'utf8'))
            }
          }
        },
        null,
        2
      ),
      'utf8'
    )

    const statuses = computeMetadataSyncStatuses(wsRoot, './metadata')
    const byPath = new Map(statuses.map((s) => [s.path, s]))
    expect(byPath.get('models/customer.ts')?.status).toBe(MetadataSyncState.synced)
    expect(byPath.get('stores/cart.ts')?.status).toBe(MetadataSyncState.localModified)
    expect(byPath.get('themes/brand.ts')?.status).toBe(MetadataSyncState.untracked)

    // Verify `partom status` loads `.partom/config.json` and emits JSON sync statuses.
    const logged: string[] = []
    vi.spyOn(console, 'log').mockImplementation((msg: unknown) => {
      logged.push(String(msg))
    })
    await linkCommand(
      parseArgs([
        'link',
        '--root',
        wsRoot,
        '--org',
        'org-acme',
        '--workspace',
        'ws-shop',
        '--project',
        'orders-web',
        '--format',
        'json'
      ])
    )
    logged.length = 0
    const statusExit = await statusCommand(parseArgs(['status', '--root', wsRoot]))
    expect(statusExit).toBe(0)
    const statusJson = JSON.parse(logged[0]!) as {
      readonly ok: boolean
      readonly workspace: string
      readonly projects: readonly string[]
      readonly syncStatuses: readonly { readonly path: string; readonly status: string }[]
    }
    expect(statusJson.ok).toBe(true)
    expect(statusJson.workspace).toBe('ws-shop')
    expect(statusJson.projects).toContain('orders-web')
    expect(statusJson.syncStatuses.length).toBe(3)
  })

  it('falls back to project root (.) when ./metadata does not exist and tracks synced vs local-modified', async () => {
    const wsRoot = createTempWorkspace()
    mkdirSync(join(wsRoot, 'models'), { recursive: true })
    mkdirSync(join(wsRoot, '.partom-sync'), { recursive: true })

    const modelPath = join(wsRoot, 'models', 'post-create-audit.ts')
    const initialSource = 'export default defineModel({ fields: { id: { type: "string" } } })\n'
    writeFileSync(modelPath, initialSource, 'utf8')
    writeFileSync(
      join(wsRoot, '.partom-sync', 'state.json'),
      JSON.stringify(
        {
          rev: 2,
          files: {
            'models/post-create-audit.ts': {
              hash: hashBytesHex(Buffer.from(initialSource, 'utf8'))
            }
          }
        },
        null,
        2
      ),
      'utf8'
    )

    const logged: string[] = []
    vi.spyOn(console, 'log').mockImplementation((msg: unknown) => {
      logged.push(String(msg))
    })

    // Link without --metadata (defaults metadataDir to "metadata", which does not exist).
    await linkCommand(
      parseArgs([
        'link',
        '--root',
        wsRoot,
        '--org',
        'org-acme',
        '--workspace',
        'ws-shop',
        '--project',
        'lib-app',
        '--format',
        'json'
      ])
    )
    const linkOut = JSON.parse(logged[0]!) as {
      readonly bindingsCount: number
      readonly syncStatuses: readonly { readonly path: string; readonly status: string }[]
    }
    expect(linkOut.bindingsCount).toBe(1)
    expect(linkOut.syncStatuses[0]).toMatchObject({
      path: 'models/post-create-audit.ts',
      status: MetadataSyncState.synced
    })

    // Status reports synced when clean.
    logged.length = 0
    expect(await statusCommand(parseArgs(['status', '--root', wsRoot]))).toBe(0)
    const cleanOut = JSON.parse(logged[0]!) as {
      readonly syncStatuses: readonly { readonly path: string; readonly status: string }[]
    }
    expect(cleanOut.syncStatuses).toHaveLength(1)
    expect(cleanOut.syncStatuses[0]).toMatchObject({
      path: 'models/post-create-audit.ts',
      status: MetadataSyncState.synced
    })

    // Editing the root-level file flips status to local-modified.
    writeFileSync(modelPath, `${initialSource}// edited\n`, 'utf8')
    logged.length = 0
    expect(await statusCommand(parseArgs(['status', '--root', wsRoot]))).toBe(0)
    const dirtyOut = JSON.parse(logged[0]!) as {
      readonly syncStatuses: readonly { readonly path: string; readonly status: string }[]
    }
    expect(dirtyOut.syncStatuses[0]).toMatchObject({
      path: 'models/post-create-audit.ts',
      status: MetadataSyncState.localModified
    })
  })
})
