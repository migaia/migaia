import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { PartCliErrorCode } from '../src/error-code.ts'
import {
  checkProjectManifestDrift,
  linkWorkspaceProject,
  loadWorkspaceConfig,
  resolveWorkspaceConfigPath,
  scanLinkedMetadataBindings,
  writeWorkspaceConfig,
  type IWorkspacePartomConfig
} from '../src/sync/workspace-config.ts'

/** Temporary workspace roots cleaned up after each test. */
const temps: string[] = []

afterEach(() => {
  while (temps.length > 0) {
    /** Temporary directory being removed. */
    const dir = temps.pop()
    if (dir !== undefined) rmSync(dir, { recursive: true, force: true })
  }
})

/** Creates an isolated temporary workspace root. */
function createTempWorkspace(): string {
  /** Temporary workspace directory. */
  const dir = mkdtempSync(join(tmpdir(), 'partom-ws-cfg-'))
  temps.push(dir)
  return dir
}

describe('<workspace>/.partom/config.{ts,json} contract', () => {
  it('writes and loads config.ts and config.json strictly under <workspace>/.partom/', async () => {
    /** Sample workspace configuration payload. */
    const sample: IWorkspacePartomConfig = {
      version: 1,
      org: { id: 'org-acme', name: 'Acme Org', catalogUrl: 'http://127.0.0.1:5173' },
      workspace: { id: 'ws-commerce', name: 'Acme Commerce' },
      user: { id: 'u-1', email: 'dev@acme.dev', credentialRef: 'keychain:partom:u-1' },
      link: {
        daemonPort: 5179,
        projects: {
          'orders-app': {
            projectId: 'orders-app',
            dir: './apps/orders',
            metadataDir: './apps/orders/metadata',
            linkedAt: '2026-11-27T06:00:00Z'
          }
        }
      },
      sync: { autoCodegen: true }
    }

    for (const fmt of ['ts', 'json'] as const) {
      const wsRoot = createTempWorkspace()
      const writtenPath = writeWorkspaceConfig(wsRoot, sample, fmt)
      expect(writtenPath).toBe(join(wsRoot, '.partom', `config.${fmt}`))
      expect(existsSync(writtenPath)).toBe(true)

      const loaded = await loadWorkspaceConfig(wsRoot)
      expect(loaded.format).toBe(fmt)
      expect(loaded.config.org.id).toBe('org-acme')
      expect(loaded.config.workspace.id).toBe('ws-commerce')
      expect(loaded.config.user.email).toBe('dev@acme.dev')
      expect(loaded.config.link.projects['orders-app']?.dir).toBe('./apps/orders')
    }
  })

  it('detects drift between .partom/config and part.project.json', async () => {
    const wsRoot = createTempWorkspace()
    const linked = await linkWorkspaceProject(wsRoot, {
      org: { id: 'org-acme', catalogUrl: 'http://127.0.0.1:5173' },
      workspace: { id: 'ws-commerce' },
      user: { id: 'u-1' },
      projectId: 'orders-app',
      projectDir: './apps/orders',
      metadataDir: './apps/orders/metadata',
      format: 'json'
    })
    expect(checkProjectManifestDrift(wsRoot, linked.config)).toEqual([])

    writeFileSync(
      join(wsRoot, 'apps', 'orders', 'part.project.json'),
      JSON.stringify({ org: 'org-other', workspace: 'ws-commerce', project: 'orders-app' })
    )
    const drifts = checkProjectManifestDrift(wsRoot, linked.config)
    expect(drifts).toHaveLength(1)
    expect(drifts[0]?.kind).toBe('mismatch')
    expect(drifts[0]?.actual?.org).toBe('org-other')
  })

  it('rejects ambiguous multiple config files in <workspace>/.partom/ with AMBIGUOUS_WORKSPACE_CONFIG', async () => {
    const wsRoot = createTempWorkspace()
    mkdirSync(join(wsRoot, '.partom'), { recursive: true })
    writeFileSync(join(wsRoot, '.partom', 'config.ts'), 'export default { version: 1 }\n')
    writeFileSync(join(wsRoot, '.partom', 'config.json'), '{"version":1}\n')

    let caught: unknown
    try {
      await loadWorkspaceConfig(wsRoot)
    } catch (err) {
      caught = err
    }
    expect((caught as { readonly code?: string })?.code).toBe(
      PartCliErrorCode.ambiguousWorkspaceConfig
    )
  })

  it('rejects config paths outside <workspace>/.partom/ with INVALID_WORKSPACE_CONFIG_PATH', () => {
    const wsRoot = createTempWorkspace()
    let caught: unknown
    try {
      resolveWorkspaceConfigPath(wsRoot, join(wsRoot, 'partom.config.ts'))
    } catch (err) {
      caught = err
    }
    expect((caught as { readonly code?: string })?.code).toBe(
      PartCliErrorCode.invalidWorkspaceConfigPath
    )
  })
})

describe('partom link & 19-kind metadata file binding scan (TC-3T-05)', () => {
  it('links a project into <workspace>/.partom/config.ts and scans local metadata kind bindings', async () => {
    const wsRoot = createTempWorkspace()
    const metaDir = join(wsRoot, 'apps', 'orders', 'metadata')
    mkdirSync(join(metaDir, 'parts'), { recursive: true })
    mkdirSync(join(metaDir, 'stores'), { recursive: true })
    mkdirSync(join(metaDir, 'layouts'), { recursive: true })
    mkdirSync(join(metaDir, 'themes'), { recursive: true })
    writeFileSync(join(metaDir, 'parts', 'order-card.tsx'), 'export default {}')
    writeFileSync(join(metaDir, 'stores', 'cart.ts'), 'export default {}')
    writeFileSync(join(metaDir, 'layouts', 'shell.ts'), 'export default {}')
    writeFileSync(join(metaDir, 'themes', 'brand.ts'), 'export default {}')

    const linked = await linkWorkspaceProject(wsRoot, {
      org: { id: 'org-acme', name: 'Acme', catalogUrl: 'http://127.0.0.1:5173' },
      workspace: { id: 'ws-commerce', name: 'Commerce' },
      user: { id: 'u-1', email: 'dev@acme.dev' },
      projectId: 'orders-app',
      projectDir: './apps/orders',
      metadataDir: './apps/orders/metadata'
    })
    expect(linked.configPath).toBe(join(wsRoot, '.partom', 'config.ts'))
    expect(linked.config.link.projects['orders-app']?.projectId).toBe('orders-app')

    const bindings = scanLinkedMetadataBindings(wsRoot, './apps/orders/metadata')
    expect(
      bindings.some((b) => b.kind === 'part' && b.files.includes('parts/order-card.tsx'))
    ).toBe(true)
    expect(bindings.some((b) => b.kind === 'store' && b.files.includes('stores/cart.ts'))).toBe(
      true
    )
    expect(bindings.some((b) => b.kind === 'layout' && b.files.includes('layouts/shell.ts'))).toBe(
      true
    )
    expect(bindings.some((b) => b.kind === 'theme' && b.files.includes('themes/brand.ts'))).toBe(
      true
    )
  })
})
