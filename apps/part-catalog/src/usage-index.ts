import {
  collectDefinitions,
  descriptorView,
  isScopedMaterialId,
  type IBlueprint
} from '@migaia/part-contract'
import { Material, scopeOfId } from './materials.ts'
import type { IProjectRef } from './project-core.ts'
import type { IStoredContent } from './records.ts'
import type { ICatalogKv } from './store.ts'
import { StoreKey } from './text.ts'

/** One indexed reference of a blueprint layer. */
export type IUsageRef = {
  /** Material id, or `asset:<hash>` for assets. */
  readonly id: string
  readonly kind: string
  readonly address: string
  readonly path: string
}

/** One reverse usage entry. */
export type IUsageEntry = IUsageRef & {
  readonly workspace: string
  readonly project: string
  readonly layer: string
  readonly blueprint: string
}

/** Key of a reference for set comparison. */
function refKey(ref: IUsageRef): string {
  return `${ref.id}\u0000${ref.address}\u0000${ref.kind}\u0000${ref.path}`
}

/** Encoded key segment. */
function seg(value: string): string {
  return encodeURIComponent(value)
}

/** Online material and asset references of one blueprint, in document order. */
export function usageRefsOf(blueprint: IBlueprint): IUsageRef[] {
  /** References. */
  const refs: IUsageRef[] = []
  for (const reference of collectDefinitions([blueprint], descriptorView([]), { located: true })) {
    if (reference.kind === 'asset')
      refs.push({
        id: `asset:${reference.id}`,
        kind: 'asset',
        address: String(reference.address),
        path: reference.path
      })
    else if (isScopedMaterialId(reference.id))
      refs.push({
        id: reference.id,
        kind: reference.kind,
        address: String(reference.address),
        path: reference.path
      })
  }
  return refs
}

/**
 * The incremental usage index of one project layer: forward keys `P/refs/<blueprint>/<layer>` hold
 * each blueprint's references; reverse keys `T/usage/<id>/…` list where an id is used. Only changed
 * blueprints are recomputed; old and new lists are compared through a Map and only added or removed
 * reverse keys are written, with material `usageCount` updated by the difference. Work is linear in
 * the changed blueprints plus their old references.
 */
export class UsageIndex {
  /** Transaction view. */
  readonly #kv: ICatalogKv
  /** Project. */
  readonly #ref: IProjectRef
  /** Project prefix. */
  readonly #prefix: string

  /** Binds the index to one project. */
  constructor(kv: ICatalogKv, ref: IProjectRef, prefix: string) {
    this.#kv = kv
    this.#ref = ref
    this.#prefix = prefix
  }

  /** Reverse key of an entry. */
  #reverse(layer: string, blueprint: string, ref: IUsageRef): string {
    return StoreKey.org.usage(
      this.#ref.tenant,
      ref.id,
      `${seg(this.#ref.workspace)}/${seg(this.#ref.project)}/${seg(layer)}/${seg(blueprint)}/${seg(ref.address)}/${seg(ref.path)}`
    )
  }

  /**
   * Updates a layer from `before` to `after`; `full` recomputes every blueprint of both sides (the
   * rebuild after a failed maintenance).
   */
  async update(
    layer: string,
    before: IStoredContent,
    after: IStoredContent,
    full: boolean
  ): Promise<void> {
    /** Documents by id on each side. */
    const old = new Map(before.blueprints.map((entry) => [entry.id, entry.document]))
    const next = new Map(after.blueprints.map((entry) => [entry.id, entry.document]))
    /** Count differences per material id. */
    const deltas = new Map<string, number>()
    for (const id of new Set([...old.keys(), ...next.keys()])) {
      /** Documents. */
      const was = old.get(id)
      const now = next.get(id)
      if (!full && JSON.stringify(was) === JSON.stringify(now)) continue
      await this.#blueprint(layer, id, now, deltas)
    }
    for (const [id, delta] of deltas) await this.#count(id, delta)
  }

  /** Recomputes one blueprint's references of a layer. */
  async #blueprint(
    layer: string,
    blueprint: string,
    document: IBlueprint | undefined,
    deltas: Map<string, number>
  ): Promise<void> {
    /** Forward key. */
    const forward = StoreKey.p.refs(this.#prefix, blueprint, layer)
    /** Old references by key. */
    const was = new Map(
      ((await this.#kv.json<IUsageRef[]>(forward)) ?? []).map((ref) => [refKey(ref), ref])
    )
    /** New references. */
    const now = document === undefined ? [] : usageRefsOf(document)
    /** New keys. */
    const nowKeys = new Set<string>()
    for (const ref of now) {
      /** Key. */
      const key = refKey(ref)
      nowKeys.add(key)
      if (was.has(key)) continue
      await this.#kv.put(this.#reverse(layer, blueprint, ref), {
        ...ref,
        workspace: this.#ref.workspace,
        project: this.#ref.project,
        layer,
        blueprint
      } satisfies IUsageEntry)
      deltas.set(ref.id, (deltas.get(ref.id) ?? 0) + 1)
    }
    for (const [key, ref] of was) {
      if (nowKeys.has(key)) continue
      await this.#kv.remove(this.#reverse(layer, blueprint, ref))
      deltas.set(ref.id, (deltas.get(ref.id) ?? 0) - 1)
    }
    if (now.length === 0) await this.#kv.remove(forward)
    else await this.#kv.put(forward, now)
  }

  /** Applies a usage count difference to a material record (assets have no counter). */
  async #count(id: string, delta: number): Promise<void> {
    if (delta === 0 || id.startsWith('asset:')) return
    /** Scope. */
    const scope = scopeOfId(id, this.#ref.tenant, this.#ref.workspace)
    if (scope === undefined) return
    /** Material. */
    const material = new Material(this.#kv, id, scope)
    /** Record. */
    const record = await material.record()
    if (record !== undefined)
      await material.put({ ...record, usageCount: Math.max(0, record.usageCount + delta) })
  }

  /**
   * Removes every forward and reverse key of the project (purge), updating material counts. Linear
   * in the project's references.
   */
  async clear(): Promise<void> {
    /** Count differences. */
    const deltas = new Map<string, number>()
    /** Prefix. */
    const prefix = StoreKey.p.refsPrefix(this.#prefix)
    for (const entry of await this.#kv.scan<IUsageRef[]>(prefix)) {
      /** `<blueprint>/<layer>`. */
      const [blueprint, layer] = entry.key.slice(prefix.length).split('/').map(decodeURIComponent)
      for (const ref of entry.value) {
        await this.#kv.remove(this.#reverse(layer as string, blueprint as string, ref))
        deltas.set(ref.id, (deltas.get(ref.id) ?? 0) - 1)
      }
      await this.#kv.remove(entry.key)
    }
    for (const [id, delta] of deltas) await this.#count(id, delta)
  }
}
