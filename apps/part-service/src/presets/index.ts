/**
 * Versioned project presets.
 *
 * Manages platform-level and tenant-level presets defining shadcn options, Tailwind theme tokens
 * (light and dark), preinstalled UI components, and default plugins. Updating a preset increments
 * its version without mutating existing projects; projects explicitly preview diffs before applying
 * a newer preset version and record every application in project history.
 */
import { CatalogFailure, Code } from '../failure.ts'
import { prefixOf, readProject, writeProject, type IProjectRef } from '../project-core.ts'
import {
  ProjectTreeStore,
  sha256Bytes,
  type ITreePushResult,
  type ITreeRevisionDelta
} from '../project-tree/index.ts'
import type { CatalogStore, ICatalogKv } from '../store.ts'
import { requireWorkspace } from '../identity/workspaces.ts'

/** Scope where a preset is owned: platform-wide, one tenant, or one workspace of a tenant. */
export type IPresetScope =
  | { readonly level: 'platform' }
  | { readonly level: 'tenant'; readonly tenant: string }
  | { readonly level: 'workspace'; readonly tenant: string; readonly workspace: string }

/** Shadcn initialization configuration stored in a preset. */
export type IPresetShadcnConfig = {
  readonly style: string
  readonly base: 'radix' | 'base' | 'aria'
  readonly baseColor: string
  readonly iconLibrary: string
  readonly radius: string
  readonly font?: string
  readonly menuColor?: string
  readonly menuAccent?: string
  readonly rtl?: boolean
}

/** Tailwind theme token overrides stored in a preset. */
export type IPresetTailwindConfig = {
  readonly lightVars: Readonly<Record<string, string>>
  readonly darkVars: Readonly<Record<string, string>>
  readonly themeTokens?: Readonly<Record<string, string>>
  readonly plugins?: readonly string[]
}

/** Versioned preset record stored in `CatalogStore`. */
export type IPresetRecord = {
  readonly id: string
  readonly name: string
  readonly scope: IPresetScope
  readonly version: number
  readonly active: boolean
  readonly shadcn: IPresetShadcnConfig
  readonly tailwind: IPresetTailwindConfig
  readonly components: readonly string[]
  readonly defaultPlugins: readonly string[]
  readonly updatedAt: string
}

/** One file entry in a preset update diff preview. */
export type IPresetFileDiff = {
  readonly path: string
  readonly status: 'added' | 'modified' | 'unchanged'
  readonly before?: string
  readonly after: string
}

/**
 * Key helpers for platform, tenant and workspace presets. Workspace presets live under their own
 * `wpreset/` segment so a scan of the tenant prefix never lists them.
 */
const PresetKey = {
  platformPrefix: (): string => 'preset/platform/',
  platform: (id: string): string => `preset/platform/${id}`,
  tenantPrefix: (tenant: string): string => `t/${tenant}/preset/`,
  tenant: (tenant: string, id: string): string => `t/${tenant}/preset/${id}`,
  workspacesPrefix: (tenant: string): string => `t/${tenant}/wpreset/`,
  workspacePrefix: (tenant: string, workspace: string): string =>
    `t/${tenant}/wpreset/${workspace}/`,
  workspace: (tenant: string, workspace: string, id: string): string =>
    `t/${tenant}/wpreset/${workspace}/${id}`
} as const

/** Number of presets stored by a workspace itself. */
export async function countWorkspacePresets(
  kv: ICatalogKv,
  tenant: string,
  workspace: string
): Promise<number> {
  return (await kv.scan(PresetKey.workspacePrefix(tenant, workspace))).length
}

/** Presets an organization and its workspaces own. */
export type IPresetCounts = { readonly org: number; readonly workspace: number }

/** Counts the presets of `tenant` and of all its workspaces, two scans whatever their number. */
export async function countTenantPresets(kv: ICatalogKv, tenant: string): Promise<IPresetCounts> {
  return {
    org: (await kv.scan(PresetKey.tenantPrefix(tenant))).length,
    workspace: (await kv.scan(PresetKey.workspacesPrefix(tenant))).length
  }
}

/** Deletes every preset of a workspace. */
export async function removeWorkspacePresets(
  tx: ICatalogKv,
  tenant: string,
  workspace: string
): Promise<void> {
  await tx.removePrefix(PresetKey.workspacePrefix(tenant, workspace))
}

/** Resolves the storage key for `scope` + `id`. */
function keyOf(scope: IPresetScope, id: string): string {
  if (scope.level === 'platform') return PresetKey.platform(id)
  if (scope.level === 'tenant') return PresetKey.tenant(scope.tenant, id)
  return PresetKey.workspace(scope.tenant, scope.workspace, id)
}

/**
 * Preset `id` a project in `workspace` of `tenant` starts from: the workspace's own preset first,
 * then the tenant's, then the platform's; undefined when none stores one.
 */
export async function findPreset(
  tx: ICatalogKv,
  tenant: string,
  workspace: string,
  id: string
): Promise<IPresetRecord | undefined> {
  return (
    (await tx.json<IPresetRecord>(PresetKey.workspace(tenant, workspace, id))) ??
    (await tx.json<IPresetRecord>(PresetKey.tenant(tenant, id))) ??
    tx.json<IPresetRecord>(PresetKey.platform(id))
  )
}

/** Renders the deterministic project files generated from `preset`. */
export function renderPresetFiles(preset: IPresetRecord): Readonly<Record<string, string>> {
  /** Generated shadcn `components.json`. */
  const componentsJson = `${JSON.stringify(
    {
      $schema: 'https://ui.shadcn.com/schema.json',
      style: preset.shadcn.style,
      base: preset.shadcn.base,
      tailwind: { baseColor: preset.shadcn.baseColor, css: 'src/theme.css' },
      iconLibrary: preset.shadcn.iconLibrary,
      rtl: preset.shadcn.rtl ?? false
    },
    null,
    2
  )}\n`

  /** Light theme CSS variable declarations. */
  const lightLines = Object.entries({
    '--radius': preset.shadcn.radius,
    ...preset.tailwind.lightVars
  }).map(([k, v]) => `  ${k}: ${v};`)
  /** Dark theme CSS variable declarations. */
  const darkLines = Object.entries(preset.tailwind.darkVars).map(([k, v]) => `  ${k}: ${v};`)
  /** Extra `@theme` declarations. */
  const themeLines = Object.entries(preset.tailwind.themeTokens ?? {}).map(
    ([k, v]) => `  ${k}: ${v};`
  )
  /** Generated `src/theme.css`. */
  const themeCss =
    [
      `:root {\n${lightLines.join('\n')}\n}`,
      `.dark {\n${darkLines.join('\n')}\n}`,
      ...(themeLines.length > 0 ? [`@theme {\n${themeLines.join('\n')}\n}`] : [])
    ].join('\n\n') + '\n'

  /** Generated `part.config.ts`. */
  const partConfig = `// Generated from preset ${preset.id}@v${preset.version}\nexport default {\n  preset: { id: ${JSON.stringify(preset.id)}, version: ${preset.version} },\n  components: ${JSON.stringify(preset.components)},\n  plugins: ${JSON.stringify(preset.defaultPlugins)}\n} as const\n`

  return {
    'components.json': componentsJson,
    'src/theme.css': themeCss,
    'part.config.ts': partConfig
  }
}

/** Manages platform-, tenant- and workspace-scoped versioned presets and preset application. */
export class PresetService {
  /** Backing catalog store. */
  readonly #store: CatalogStore
  /** Shared tree store for applying preset files to project trees. */
  readonly #tree = new ProjectTreeStore()

  /** Binds the service to `store`. */
  constructor(store: CatalogStore) {
    this.#store = store
  }

  /** Creates a new version-1 preset in `scope`. */
  async create(input: Omit<IPresetRecord, 'version' | 'active'>): Promise<IPresetRecord> {
    /** Storage key. */
    const key = keyOf(input.scope, input.id)
    return this.#store.transaction(async (tx) => {
      if (input.scope.level === 'workspace')
        await requireWorkspace(tx, input.scope.tenant, input.scope.workspace)
      if ((await tx.json<IPresetRecord>(key)) !== undefined) {
        throw new CatalogFailure(Code.materialExists)
      }
      /** Version-1 preset record. */
      const record: IPresetRecord = { ...input, version: 1, active: true }
      await tx.put(key, record)
      return record
    })
  }

  /** Updates a preset, bumping its `version` without modifying any existing project. */
  async update(
    scope: IPresetScope,
    id: string,
    patch: Partial<
      Pick<
        IPresetRecord,
        'name' | 'shadcn' | 'tailwind' | 'components' | 'defaultPlugins' | 'active'
      >
    >,
    now: string
  ): Promise<IPresetRecord> {
    /** Storage key. */
    const key = keyOf(scope, id)
    return this.#store.transaction(async (tx) => {
      /** Existing preset record. */
      const current = await tx.json<IPresetRecord>(key)
      if (current === undefined) throw new CatalogFailure(Code.materialNotFound)
      /** Next bumped version record. */
      const next: IPresetRecord = {
        ...current,
        ...patch,
        version: current.version + 1,
        updatedAt: now
      }
      await tx.put(key, next)
      return next
    })
  }

  /**
   * Presets visible in `workspace` of `tenant`: platform, tenant and workspace presets, where a
   * narrower scope replaces a wider preset of the same id, as `findPreset` resolves it.
   */
  async listForWorkspace(tenant: string, workspace: string): Promise<readonly IPresetRecord[]> {
    /** Visible presets by id, wider scopes first so narrower ones overwrite them. */
    const byId = new Map<string, IPresetRecord>()
    for (const preset of await this.list(tenant)) byId.set(preset.id, preset)
    for (const entry of await this.#store.kv.scan<IPresetRecord>(
      PresetKey.workspacePrefix(tenant, workspace)
    ))
      byId.set(entry.value.id, entry.value)
    return [...byId.values()]
  }

  /** Lists all visible presets (platform presets plus optional tenant presets). */
  async list(tenant?: string): Promise<readonly IPresetRecord[]> {
    /** Platform presets. */
    const platform = await this.#store.kv.scan<IPresetRecord>(PresetKey.platformPrefix())
    /** Tenant presets when `tenant` is specified. */
    const scoped =
      tenant === undefined
        ? []
        : await this.#store.kv.scan<IPresetRecord>(PresetKey.tenantPrefix(tenant))
    return [...platform.map((e) => e.value), ...scoped.map((e) => e.value)]
  }

  /** Reads one preset by scope and id. */
  async get(scope: IPresetScope, id: string): Promise<IPresetRecord | undefined> {
    return this.#store.kv.json<IPresetRecord>(keyOf(scope, id))
  }

  /** Duplicates an existing preset under a new version-1 id within `targetScope`. */
  async duplicate(
    sourceScope: IPresetScope,
    sourceId: string,
    target: { readonly scope: IPresetScope; readonly id: string; readonly name: string },
    now: string
  ): Promise<IPresetRecord> {
    /** Source preset record. */
    const source = await this.get(sourceScope, sourceId)
    if (source === undefined) throw new CatalogFailure(Code.materialNotFound)
    return this.create({
      id: target.id,
      name: target.name,
      scope: target.scope,
      shadcn: { ...source.shadcn },
      tailwind: {
        lightVars: { ...source.tailwind.lightVars },
        darkVars: { ...source.tailwind.darkVars },
        ...(source.tailwind.themeTokens === undefined
          ? {}
          : { themeTokens: { ...source.tailwind.themeTokens } }),
        ...(source.tailwind.plugins === undefined ? {} : { plugins: [...source.tailwind.plugins] })
      },
      components: [...source.components],
      defaultPlugins: [...source.defaultPlugins],
      updatedAt: now
    })
  }

  /** Marks an existing preset inactive without modifying projects already created from it. */
  async deactivate(scope: IPresetScope, id: string, now: string): Promise<IPresetRecord> {
    return this.update(scope, id, { active: false }, now)
  }

  /** Lists project revision history entries produced by preset applications. */
  async listHistory(ref: IProjectRef): Promise<readonly ITreeRevisionDelta[]> {
    /** All committed revisions of the project tree. */
    const revisions = await this.#tree.listRevisions(this.#store.kv, prefixOf(ref))
    return revisions.filter((entry) => entry.reason?.startsWith('preset.apply:') === true)
  }

  /** Computes a non-mutating file diff preview before applying `preset` to `ref`. */
  async previewDiff(ref: IProjectRef, preset: IPresetRecord): Promise<readonly IPresetFileDiff[]> {
    /** Project prefix. */
    const prefix = prefixOf(ref)
    /** Current tree head. */
    const head = await this.#tree.readHead(this.#store.kv, prefix)
    /** Rendered files for `preset`. */
    const rendered = renderPresetFiles(preset)
    /** Computed diff list. */
    const diffs: IPresetFileDiff[] = []
    for (const [path, after] of Object.entries(rendered)) {
      /** Existing tree entry, if any. */
      const existing = head.files[path]
      if (existing === undefined) {
        diffs.push({ path, status: 'added', after })
        continue
      }
      /** Existing file bytes. */
      const bytes = await this.#tree.readBlob(this.#store.kv, prefix, existing.hash)
      /** Decoded existing UTF-8 content. */
      const before = bytes === null ? '' : new TextDecoder().decode(bytes)
      diffs.push({
        path,
        status: before === after ? 'unchanged' : 'modified',
        before,
        after
      })
    }
    return diffs
  }

  /**
   * Applies `preset` to `ref`, writing generated files into the project tree and updating
   * `project.preset`.
   */
  async applyToProject(
    ref: IProjectRef,
    preset: IPresetRecord,
    actor: string,
    now: string
  ): Promise<{
    readonly push: ITreePushResult
    readonly preset: { readonly id: string; readonly version: number }
  }> {
    /** Project prefix. */
    const prefix = prefixOf(ref)
    /** Rendered files for `preset`. */
    const rendered = renderPresetFiles(preset)
    /** UTF-8 encoder. */
    const encoder = new TextEncoder()
    return this.#store.transaction(async (tx) => {
      /** Target project record. */
      const project = await readProject(tx, prefix)
      if (project === undefined || project.deletedAt !== undefined) {
        throw new CatalogFailure(Code.scopeNotFound)
      }
      /** Current tree head for base rev. */
      const head = await this.#tree.readHead(tx, prefix)
      /** Encoded changes ready for `putTree`. */
      const changes = Object.entries(rendered).map(([path, text]) => {
        /** Encoded UTF-8 bytes. */
        const bytes = encoder.encode(text)
        return { path, bytes, hash: sha256Bytes(bytes) }
      })
      /** Committed tree push with preset application history reason. */
      const push = await this.#tree.putTree(tx, prefix, {
        base: head.rev,
        changes,
        actor,
        now,
        reason: `preset.apply:${preset.id}@v${preset.version}`
      })
      /** Updated preset stamp on the project record. */
      const stamp = { id: preset.id, version: preset.version }
      await writeProject(tx, ref, { ...project, preset: stamp, version: project.version + 1 })
      return { push, preset: stamp }
    })
  }
}
