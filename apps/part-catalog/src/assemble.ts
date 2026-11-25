import {
  checkDelivery,
  collectDefinitions,
  descriptorView,
  hashBytes,
  rewriteAssetRefs,
  type IBlueprint,
  type IDataDefinitionRef,
  type IDescriptor,
  type IPartSnapshot,
  type IRemoteModuleRef
} from '@migaia/part-contract'
import { CatalogFailure, Code } from './failure.ts'
import type { IAssetRecord, IManifestFile, IStoredContent } from './records.ts'
import type { IRuleSeverities } from './rule-policy.ts'
import { putScopedBytes, type ICatalogKv } from './store.ts'
import { OrgText, StoreKey } from './text.ts'
import { uploadIssues } from './validate.ts'

/** Online data definitions and modules the lock table contributes (filled by the material batch). */
export type IOnlineParts = {
  readonly descriptors: readonly IDescriptor[]
  readonly data: readonly IDataDefinitionRef[]
  readonly modules: readonly IRemoteModuleRef[]
}

/** Inputs of one assembly. */
export type IAssembleInput = {
  readonly kv: ICatalogKv
  readonly prefix: string
  readonly tenant: string
  readonly project: string
  readonly content: IStoredContent
  readonly manifest: IManifestFile
  readonly online: IOnlineParts
  readonly tag: string
  readonly publicBase: string
  readonly severities?: IRuleSeverities
}

/** One assembled snapshot: its bytes, hash, parsed form and referenced asset hashes. */
export type IAssembled = {
  readonly bytes: Uint8Array
  readonly hash: string
  readonly snapshot: IPartSnapshot
  readonly assets: readonly string[]
}

/** UTF-8 JSON bytes of a value. */
function jsonBytes(value: unknown): Uint8Array {
  return new TextEncoder().encode(JSON.stringify(value))
}

/**
 * Published module references of the draft modules: bytes copied from the draft module route to the
 * published module route under the same content-hash file name (draft URLs `drafts/m/<f>` become
 * `m/<f>`). Linear in the modules.
 */
async function publishModules(
  kv: ICatalogKv,
  prefix: string,
  modules: IStoredContent['modules']
): Promise<IRemoteModuleRef[]> {
  /** Published references. */
  const refs: IRemoteModuleRef[] = []
  for (const module of modules) {
    /** Draft file name, when the module lives on the draft route. */
    const file = module.built.url.startsWith('drafts/m/')
      ? module.built.url.slice('drafts/m/'.length)
      : undefined
    if (file !== undefined) {
      /** Draft bytes. */
      const bytes = await kv.bytes(StoreKey.p.draftModule(prefix, file))
      if (bytes !== null) await putScopedBytes(kv, prefix, StoreKey.p.module(prefix, file), bytes)
    }
    refs.push(file === undefined ? module.built : { ...module.built, url: `m/${file}` })
  }
  return refs
}

/**
 * Asset hashes the blueprints reference and the references that do not resolve to an undeleted
 * asset record of the project. One key read per distinct hash.
 */
async function assetRefs(
  kv: ICatalogKv,
  prefix: string,
  blueprints: readonly IBlueprint[],
  view: ReturnType<typeof descriptorView>
): Promise<{ readonly hashes: string[]; readonly missing: unknown[] }> {
  /** Resolved hashes. */
  const resolved = new Map<string, boolean>()
  /** Missing references. */
  const missing: unknown[] = []
  for (const reference of collectDefinitions(blueprints, view, { located: true })) {
    if (reference.kind !== 'asset') continue
    if (!resolved.has(reference.id)) {
      /** Record. */
      const record = await kv.json<IAssetRecord>(StoreKey.p.asset(prefix, reference.id))
      resolved.set(reference.id, record !== undefined && record.deleted !== true)
    }
    if (resolved.get(reference.id) !== true) missing.push(reference)
  }
  return { hashes: [...resolved.keys()].filter((hash) => resolved.get(hash) === true), missing }
}

/** Rewrites asset refs of one draft blueprint to public tenant asset URLs. */
function rewritePublicBlueprint(
  blueprint: IBlueprint,
  publicBase: string,
  tenant: string
): IBlueprint {
  return rewriteAssetRefs(blueprint, (hash) => OrgText.publicAsset(publicBase, tenant, hash))
}

/**
 * Assembles a snapshot from checkpoint content without running project code: blueprints with asset
 * references rewritten to public addresses, draft modules published, online parts from the lock
 * table, `lock.definitions` collected over the manifest plus online descriptors, then the delivery
 * check and upload validation. Any failure is `PUBLISH_REJECTED` with every reason; nothing is
 * written except module copies (content-addressed, harmless when rolled back).
 */
export async function assembleSnapshot(input: IAssembleInput): Promise<IAssembled> {
  /** Descriptors the assembly sees. */
  const catalog = [...input.manifest.descriptors, ...input.online.descriptors]
  /** Catalog view. */
  const view = descriptorView(catalog)
  /** Draft blueprints. */
  const drafts = input.content.blueprints.map((entry) => entry.document)
  /** Asset references. */
  const assets = await assetRefs(input.kv, input.prefix, drafts, view)
  if (assets.missing.length > 0)
    throw new CatalogFailure(Code.publishRejected, {
      extra: { missing: [], missingStores: [], missingAssets: assets.missing, issues: [] }
    })
  /** Blueprints with public asset addresses. */
  const blueprints = drafts.map((blueprint) =>
    rewritePublicBlueprint(blueprint, input.publicBase, input.tenant)
  )
  /** Referenced definitions. */
  const definitions = collectDefinitions(blueprints, view)
  /** Referenced descriptors (manifest and online). */
  const referenced = new Set(definitions)
  /** Lock blueprint entries. */
  const lockBlueprints = []
  for (const blueprint of blueprints)
    lockBlueprints.push({
      id: blueprint.id,
      version: blueprint.version,
      hash: await hashBytes(jsonBytes(blueprint))
    })
  /** Snapshot. */
  const snapshot: IPartSnapshot = {
    lock: {
      format: 1,
      project: input.project,
      tag: input.tag,
      blueprints: lockBlueprints,
      definitions,
      modules: [
        ...(await publishModules(input.kv, input.prefix, input.content.modules)),
        ...input.online.modules
      ],
      ...(input.online.data.length === 0 ? {} : { data: input.online.data })
    },
    blueprints,
    descriptors: catalog.filter((descriptor) => referenced.has(descriptor.id))
  }
  /** Delivery result. */
  const delivery = checkDelivery(snapshot, input.manifest.manifest)
  /** Upload issues. */
  const issues = uploadIssues(snapshot, input.severities)
  if (!delivery.ok || issues.length > 0)
    throw new CatalogFailure(Code.publishRejected, {
      extra: {
        missing: delivery.ok ? [] : delivery.missing,
        missingStores: delivery.ok ? [] : delivery.missingStores,
        missingAssets: [],
        issues
      }
    })
  /** Bytes. */
  const bytes = jsonBytes(snapshot)
  return { bytes, hash: await hashBytes(bytes), snapshot, assets: assets.hashes }
}
