/**
 * Platform-level & project-level Integration Registry service (`@migaia/part-catalog`).
 *
 * Manages platform-approved third-party integrations (seeded with exact lockfile versions from
 * `DEFAULT_PLATFORM_INTEGRATIONS`), project-level enable/disable/configure mutations written to
 * `part.config.ts` (refusing disable while referenced and listing referrers), and audited platform
 * version upgrade offers with `package.json` diffs, apply, and undo.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import {
  checkProjectIntegrations,
  computeIntegrationUpgradeOffer,
  DEFAULT_PLATFORM_INTEGRATIONS,
  deriveProjectPackageJson,
  findIntegrationReferrers,
  IntegrationStatus,
  literal,
  scanProject,
  type IDerivedPackageJson,
  type IFinding,
  type IIntegrationEntry,
  type IIntegrationUpgradeOffer,
  type IProject
} from '@migaia/part-host'
import { CatalogFailure, Code } from './failure.ts'
import { prefixOf, type IProjectRef } from './project-core.ts'
import { ProjectTreeStore } from './project-tree/index.ts'
import type { CatalogStore, ICatalogKv } from './store.ts'

/** KV key storing platform integration overrides (seeded from `DEFAULT_PLATFORM_INTEGRATIONS`). */
const PLATFORM_INTEGRATIONS_KEY = 'platform/integrations'

/** KV key storing per-project locked integration versions for upgrade offers & undo. */
const projectIntegrationLockKey = (prefix: string): string => `${prefix}/integrations/lock`

/** Stored per-project integration lock & last-applied undo snapshot. */
type IProjectIntegrationLock = {
  readonly versions: Readonly<Record<string, string>>
  readonly previous?: Readonly<Record<string, string>>
}

/** Stored platform integration registry payload. */
type IStoredPlatformRegistry = {
  readonly items: readonly IIntegrationEntry[]
  readonly history: readonly {
    readonly at: string
    readonly actor: string
    readonly id: string
    readonly fromPackages: Readonly<Record<string, string>>
    readonly toPackages: Readonly<Record<string, string>>
  }[]
}

/** Materializes a project's committed tree into a temp directory and runs `scanProject`. */
async function scanCatalogProject(
  kv: ICatalogKv,
  tree: ProjectTreeStore,
  ref: IProjectRef
): Promise<{ readonly project: IProject; readonly rev: number; readonly cleanup: () => void }> {
  const prefix = prefixOf(ref)
  const head = await tree.readHead(kv, prefix)
  const dir = mkdtempSync(join(tmpdir(), 'part-catalog-int-'))
  try {
    for (const entry of Object.values(head.files)) {
      const blob = await tree.readBlob(kv, prefix, entry.hash)
      if (blob === null) continue
      const target = join(dir, entry.path)
      mkdirSync(dirname(target), { recursive: true })
      writeFileSync(target, blob)
    }
    if (!('part.project.json' in head.files)) {
      writeFileSync(
        join(dir, 'part.project.json'),
        JSON.stringify({ org: ref.tenant, project: ref.project })
      )
    }
    const project = await scanProject(dir)
    return {
      project,
      rev: head.rev,
      cleanup: () => rmSync(dir, { recursive: true, force: true })
    }
  } catch (error) {
    rmSync(dir, { recursive: true, force: true })
    throw error
  }
}

/** Service managing platform-level and project-level third-party integrations. */
export class IntegrationsService {
  /** Shared project tree store. */
  readonly #tree = new ProjectTreeStore()

  /** Reads the active platform integration registry (defaulting to exact lockfile seed). */
  async listPlatform(kv: ICatalogKv): Promise<{
    readonly items: readonly IIntegrationEntry[]
    readonly history: IStoredPlatformRegistry['history']
  }> {
    const stored = await kv.json<IStoredPlatformRegistry>(PLATFORM_INTEGRATIONS_KEY)
    if (stored !== undefined && stored.items.length > 0) {
      return { items: stored.items, history: stored.history }
    }
    return { items: DEFAULT_PLATFORM_INTEGRATIONS, history: [] }
  }

  /** Updates a platform integration entry (packages, status, allowedTenants, releaseNotes). */
  async updatePlatformIntegration(
    store: CatalogStore,
    id: string,
    patch: {
      readonly packages?: Readonly<Record<string, string>>
      readonly status?: IntegrationStatus
      readonly allowedTenants?: readonly string[] | '*'
      readonly releaseNotes?: string
    },
    actor: string,
    now: string
  ): Promise<IIntegrationEntry> {
    return store.transaction(async (tx) => {
      const current = await this.listPlatform(tx)
      const idx = current.items.findIndex((item) => item.id === id)
      if (idx < 0) throw new CatalogFailure(Code.scopeNotFound)
      const prev = current.items[idx] as IIntegrationEntry
      const updated: IIntegrationEntry = {
        ...prev,
        ...(patch.packages === undefined ? {} : { packages: patch.packages }),
        ...(patch.status === undefined ? {} : { status: patch.status }),
        ...(patch.allowedTenants === undefined ? {} : { allowedTenants: patch.allowedTenants }),
        ...(patch.releaseNotes === undefined ? {} : { releaseNotes: patch.releaseNotes })
      }
      const nextItems = [...current.items]
      nextItems[idx] = updated
      const nextHistory = [
        ...current.history,
        {
          at: now,
          actor,
          id,
          fromPackages: prev.packages,
          toPackages: updated.packages
        }
      ]
      await tx.put(PLATFORM_INTEGRATIONS_KEY, {
        items: nextItems,
        history: nextHistory
      } satisfies IStoredPlatformRegistry)
      return updated
    })
  }

  /** Lists project-level integrations, derived `package.json`, referrers, findings, and offers. */
  async listProjectIntegrations(
    kv: ICatalogKv,
    ref: IProjectRef
  ): Promise<{
    readonly derivedPackageJson: IDerivedPackageJson
    readonly items: readonly (IIntegrationEntry & {
      readonly enabled: boolean
      readonly referrers: readonly string[]
      readonly lockedVersion?: string
    })[]
    readonly findings: readonly IFinding[]
    readonly upgradeOffers: readonly IIntegrationUpgradeOffer[]
  }> {
    const { items: registry } = await this.listPlatform(kv)
    const lock = await kv.json<IProjectIntegrationLock>(projectIntegrationLockKey(prefixOf(ref)))
    const scanned = await scanCatalogProject(kv, this.#tree, ref)
    try {
      const derived = deriveProjectPackageJson(scanned.project, { registry })
      const findings = checkProjectIntegrations(scanned.project, {
        registry,
        tenantId: ref.tenant,
        lockedVersions: lock?.versions
      })
      const items = registry.map((entry) => ({
        ...entry,
        enabled: derived.enabledIntegrations.includes(entry.id),
        referrers: findIntegrationReferrers(scanned.project, entry.id, registry),
        ...(lock?.versions[entry.id] === undefined
          ? {}
          : { lockedVersion: lock.versions[entry.id] })
      }))
      const upgradeOffers: IIntegrationUpgradeOffer[] = []
      for (const entry of registry) {
        if (!derived.enabledIntegrations.includes(entry.id)) continue
        const lockedVer = lock?.versions[entry.id]
        const primaryPkg = Object.keys(entry.packages)[0]
        const regVer = primaryPkg === undefined ? undefined : entry.packages[primaryPkg]
        if (lockedVer !== undefined && regVer !== undefined && lockedVer !== regVer && primaryPkg) {
          const lockedRegistry = registry.map((r) =>
            r.id === entry.id ? { ...r, packages: { ...r.packages, [primaryPkg]: lockedVer } } : r
          )
          const offer = computeIntegrationUpgradeOffer(
            scanned.project,
            entry.id,
            entry.packages,
            lockedRegistry
          )
          if (offer !== undefined) upgradeOffers.push(offer)
        }
      }
      return { derivedPackageJson: derived, items, findings, upgradeOffers }
    } finally {
      scanned.cleanup()
    }
  }

  /**
   * Mutates a project's integration (`enable`, `disable`, `configure`, `upgrade`, `undoUpgrade`).
   * Refuses `disable` when metadata references the integration, returning the exact referrers.
   */
  async mutateProjectIntegration(
    store: CatalogStore,
    ref: IProjectRef,
    input: {
      readonly action: 'enable' | 'disable' | 'configure' | 'upgrade' | 'undoUpgrade'
      readonly integration: string
      readonly options?: Readonly<Record<string, unknown>>
    },
    actor: string,
    now: string
  ): Promise<{
    readonly ok: boolean
    readonly action: string
    readonly integration: string
    readonly rev: number
    readonly derivedPackageJson: IDerivedPackageJson
    readonly referrers?: readonly string[]
  }> {
    const prefix = prefixOf(ref)
    const { items: registry } = await this.listPlatform(store.kv)
    const entry = registry.find((r) => r.id === input.integration)
    if (entry === undefined) throw new CatalogFailure(Code.scopeNotFound)
    const lockKey = projectIntegrationLockKey(prefix)
    const scanned = await scanCatalogProject(store.kv, this.#tree, ref)
    try {
      if (input.action === 'upgrade' || input.action === 'undoUpgrade') {
        const primaryVer = Object.values(entry.packages)[0] ?? ''
        const prevLock = (await store.kv.json<IProjectIntegrationLock>(lockKey)) ?? {
          versions: {}
        }
        const nextVersions =
          input.action === 'upgrade'
            ? { ...prevLock.versions, [entry.id]: primaryVer }
            : prevLock.previous !== undefined
              ? { ...prevLock.previous }
              : { ...prevLock.versions }
        await store.transaction(async (tx) => {
          await tx.put(lockKey, {
            versions: nextVersions,
            previous: prevLock.versions
          } satisfies IProjectIntegrationLock)
        })
        const effectiveRegistry = registry.map((r) => {
          const v = nextVersions[r.id]
          const firstPkg = Object.keys(r.packages)[0]
          if (v !== undefined && firstPkg !== undefined) {
            return { ...r, packages: { ...r.packages, [firstPkg]: v } }
          }
          return r
        })
        return {
          ok: true,
          action: input.action,
          integration: entry.id,
          rev: scanned.rev,
          derivedPackageJson: deriveProjectPackageJson(scanned.project, {
            registry: effectiveRegistry
          })
        }
      }

      if (input.action === 'enable') {
        if (entry.status === IntegrationStatus.blocked) {
          throw new CatalogFailure(Code.authForbidden, {
            extra: { code: 'INTEGRATION_NOT_APPROVED', integration: entry.id }
          })
        }
        if (entry.allowedTenants !== '*' && !entry.allowedTenants.includes(ref.tenant)) {
          throw new CatalogFailure(Code.authForbidden, {
            extra: { code: 'INTEGRATION_NOT_APPROVED', integration: entry.id }
          })
        }
      }

      if (input.action === 'disable') {
        const referrers = findIntegrationReferrers(scanned.project, entry.id, registry)
        if (referrers.length > 0) {
          throw new CatalogFailure(Code.commandInputInvalid, {
            extra: {
              code: 'UNIT_REFERENCED',
              integration: entry.id,
              referrers
            }
          })
        }
      }

      const pluginName = entry.adapterPlugin ?? entry.id
      const currentPlugins = [...(scanned.project.config.plugins ?? [])]
      const nextPlugins =
        input.action === 'enable'
          ? currentPlugins.includes(pluginName)
            ? currentPlugins
            : [...currentPlugins, pluginName]
          : input.action === 'disable'
            ? currentPlugins.filter((p) => p !== pluginName)
            : currentPlugins
      const nextPluginOptions = {
        ...scanned.project.config.pluginOptions,
        ...(input.action === 'configure' && input.options !== undefined
          ? { [pluginName]: input.options }
          : {})
      }
      const nextConfig = {
        ...scanned.project.config,
        plugins: nextPlugins,
        ...(Object.keys(nextPluginOptions).length > 0 ? { pluginOptions: nextPluginOptions } : {})
      }
      const configText = `import { defineProjectConfig } from '@migaia/part-host'\nexport default defineProjectConfig(${literal(nextConfig)})\n`
      const pushed = await store.transaction(async (tx) => {
        const res = await this.#tree.putTree(tx, prefix, {
          base: scanned.rev,
          changes: [{ path: 'part.config.ts', bytes: new TextEncoder().encode(configText) }],
          actor,
          now
        })
        const prevLock = (await tx.json<IProjectIntegrationLock>(lockKey)) ?? { versions: {} }
        const primaryVer = Object.values(entry.packages)[0]
        const nextVersions = { ...prevLock.versions }
        if (input.action === 'enable' && primaryVer !== undefined) {
          nextVersions[entry.id] = primaryVer
        } else if (input.action === 'disable') {
          delete nextVersions[entry.id]
        }
        await tx.put(lockKey, {
          versions: nextVersions,
          previous: prevLock.versions
        } satisfies IProjectIntegrationLock)
        return res
      })
      const derived = deriveProjectPackageJson(
        { ...scanned.project, config: nextConfig },
        {
          registry
        }
      )
      return {
        ok: true,
        action: input.action,
        integration: entry.id,
        rev: pushed.rev,
        derivedPackageJson: derived
      }
    } finally {
      scanned.cleanup()
    }
  }
}
