/** Two-way content differences of drafts: JSON Patch between blueprints and per-artifact changes. */
import { pointerToken } from '../binding.ts'
import { isRecord } from '../record.ts'
import type { IBlueprint, IJsonPatchOperation } from '../types.ts'

/**
 * Draft content compared by `diffDraftContent`: blueprints by id, module sources by module name and
 * locked revision hashes by material id.
 */
export type IDraftContent = {
  readonly blueprints: Readonly<Record<string, IBlueprint>>
  readonly modules: Readonly<Record<string, string>>
  readonly locks: Readonly<Record<string, string>>
}

/**
 * Difference of two draft contents: one patch group per changed artifact (`key` as `artifactKey`
 * writes it), and the affected blueprint ids, module names and material ids.
 */
export type IDraftDiff = {
  readonly patch: readonly { readonly key: string; readonly ops: readonly IJsonPatchOperation[] }[]
  readonly blueprints: readonly string[]
  readonly modules: readonly string[]
  readonly locks: readonly string[]
}

/** Appends the operations turning `before` into `after` at `path`; each value is visited once. */
function diffValue(
  before: unknown,
  after: unknown,
  path: string,
  ops: IJsonPatchOperation[]
): void {
  if (Object.is(before, after)) return
  if (Array.isArray(before) && Array.isArray(after)) {
    diffArray(before, after, path, ops)
    return
  }
  if (isRecord(before) && isRecord(after)) {
    diffObject(before, after, path, ops)
    return
  }
  ops.push({ op: 'replace', path, value: after })
}

/** Arrays by position: common prefix recursively, extra tail removed from the end or appended. */
function diffArray(
  before: readonly unknown[],
  after: readonly unknown[],
  path: string,
  ops: IJsonPatchOperation[]
): void {
  /** Length both arrays share. */
  const common = Math.min(before.length, after.length)
  for (let index = 0; index < common; index += 1)
    diffValue(before[index], after[index], `${path}/${index}`, ops)
  for (let index = before.length - 1; index >= common; index -= 1)
    ops.push({ op: 'remove', path: `${path}/${index}` })
  for (let index = common; index < after.length; index += 1)
    ops.push({ op: 'add', path: `${path}/${index}`, value: after[index] })
}

/** Objects by key: removed keys, changed keys recursively, added keys. */
function diffObject(
  before: Readonly<Record<string, unknown>>,
  after: Readonly<Record<string, unknown>>,
  path: string,
  ops: IJsonPatchOperation[]
): void {
  for (const [key, value] of Object.entries(before)) {
    /** Pointer of the key. */
    const child = `${path}/${pointerToken(key)}`
    if (!Object.hasOwn(after, key)) ops.push({ op: 'remove', path: child })
    else diffValue(value, after[key], child, ops)
  }
  for (const [key, value] of Object.entries(after))
    if (!Object.hasOwn(before, key))
      ops.push({ op: 'add', path: `${path}/${pointerToken(key)}`, value })
}

/**
 * JSON Patch turning `before` into `after`, using only `add`, `remove` and `replace`. Objects
 * compare by key, arrays by position (moves become replaces). Linear in the size of both documents;
 * never throws and does not modify its inputs; patch values share references with `after`.
 */
export function diffBlueprint(
  before: IBlueprint,
  after: IBlueprint
): readonly IJsonPatchOperation[] {
  /** Collected operations. */
  const ops: IJsonPatchOperation[] = []
  diffValue(before, after, '', ops)
  return ops
}

/** Ordered keys of `before` then keys only `after` has. */
function unionKeys(
  before: Readonly<Record<string, unknown>>,
  after: Readonly<Record<string, unknown>>
): string[] {
  /** Keys in order. */
  const keys = Object.keys(before)
  for (const key of Object.keys(after)) if (!Object.hasOwn(before, key)) keys.push(key)
  return keys
}

/** Whole-document operation of an artifact present on one side only, or a changed module source. */
function wholeOps(has: { before: boolean; after: boolean }, value: unknown): IJsonPatchOperation[] {
  if (!has.before) return [{ op: 'add', path: '', value }]
  if (!has.after) return [{ op: 'remove', path: '' }]
  return [{ op: 'replace', path: '', value }]
}

/**
 * Difference of two draft contents: blueprints on both sides diff with `diffBlueprint`, one-sided
 * blueprints and modules are whole `add`/`remove`, changed module sources a whole `replace`, and
 * locks compare revision hashes. Groups follow `before` key order then keys new in `after`
 * (blueprints, then modules). Linear in both contents; never throws.
 */
export function diffDraftContent(before: IDraftContent, after: IDraftContent): IDraftDiff {
  /** Result lists. */
  const patch: { key: string; ops: readonly IJsonPatchOperation[] }[] = []
  const blueprints: string[] = []
  const modules: string[] = []
  const locks: string[] = []
  for (const id of unionKeys(before.blueprints, after.blueprints)) {
    /** Presence on each side. */
    const has = {
      before: Object.hasOwn(before.blueprints, id),
      after: Object.hasOwn(after.blueprints, id)
    }
    /** Operations of this blueprint. */
    const ops =
      has.before && has.after
        ? diffBlueprint(before.blueprints[id] as IBlueprint, after.blueprints[id] as IBlueprint)
        : wholeOps(has, after.blueprints[id])
    if (ops.length === 0) continue
    patch.push({ key: id, ops })
    blueprints.push(id)
  }
  for (const name of unionKeys(before.modules, after.modules)) {
    /** Presence on each side. */
    const has = {
      before: Object.hasOwn(before.modules, name),
      after: Object.hasOwn(after.modules, name)
    }
    if (has.before && has.after && before.modules[name] === after.modules[name]) continue
    patch.push({ key: name, ops: wholeOps(has, after.modules[name]) })
    modules.push(name)
  }
  for (const id of unionKeys(before.locks, after.locks))
    if (before.locks[id] !== after.locks[id]) locks.push(id)
  return { patch, blueprints, modules, locks }
}
