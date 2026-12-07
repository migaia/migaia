/**
 * Part and hook majors and blueprint migration. A part declares the major of its props structure
 * and one declarative step per older major; nodes in pages, project fragments and layout trees
 * record the major they were written for (`partMajor`, 1 when left out). A hook does the same over
 * its `args`, and a node's hook entry records `major`. The contract check reports invalid
 * definitions (`PART_MIGRATION_INVALID`, `HOOK_MIGRATION_INVALID`) and usages behind or beyond
 * their material (`PART_MAJOR_OUTDATED`, `PART_MAJOR_UNKNOWN`, `HOOK_MAJOR_OUTDATED`,
 * `HOOK_MAJOR_UNKNOWN`).
 */
import type { IFinding } from './check.ts'
import type { IHookConfig, IPartConfig, IPartMigration } from './define.ts'
import { HostErrorCode } from './error-code.ts'
import { FRAGMENT_PAGE_PREFIX } from './edit-fragments.ts'
import { nodeKey } from './graph-types.ts'
import { layoutTreePage } from './node-layout.ts'
import { childNodesOf } from './page-tree.ts'
import { resolveHookUnit } from './scan-extras.ts'
import {
  resolvePartId,
  unitKey,
  type IPage,
  type IPageNode,
  type IProject,
  type IUnit
} from './scan.ts'
import { hostErrorText, partMigrationRuleText } from './text.ts'

/** Major and migration fields shared by part and hook definitions. */
type IMajorConfig = {
  readonly major?: number
  readonly migrations?: readonly IPartMigration[]
}

/** Current major of a part or hook and how many usages were written for an older one. */
export type IMaterialMajor = {
  readonly major: number
  readonly outdatedUsages: number
}

/** Part config of `unit`, or undefined when the unit is not a part. */
export function partConfigOf(unit: IUnit): IPartConfig | undefined {
  return unit.config.kind === 'part' ? (unit.config as IPartConfig) : undefined
}

/** Hook config of `unit`, or undefined when the unit is not a hook. */
export function hookConfigOf(unit: IUnit): IHookConfig | undefined {
  return unit.config.kind === 'hook' ? (unit.config as IHookConfig) : undefined
}

/** True when `value` is an integer of at least 1. */
function isMajor(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1
}

/** True when `value` is a non-null object that is not an array. */
function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** True when every value of `record` is a string. */
function stringValues(record: Readonly<Record<string, unknown>>): boolean {
  for (const value of Object.values(record)) if (typeof value !== 'string') return false
  return true
}

/** True when `op` is one known operation with fields of the right types; events only when allowed. */
function isMigrationOp(op: unknown, events: boolean): boolean {
  if (!isRecord(op)) return false
  /** Operation names present on `op`. */
  const keys = Object.keys(op)
  if (keys.length !== 1) return false
  /** Fields of the operation. */
  const body = op[keys[0] as string]
  if (!isRecord(body)) return false
  switch (keys[0]) {
    case 'renameEvent':
      return events && typeof body.from === 'string' && typeof body.to === 'string'
    case 'rename':
      return typeof body.from === 'string' && typeof body.to === 'string'
    case 'remove':
      return typeof body.prop === 'string'
    case 'default':
      return typeof body.prop === 'string' && body.value !== undefined
    case 'mapValue':
      return typeof body.prop === 'string' && isRecord(body.values) && stringValues(body.values)
    default:
      return false
  }
}

/** Problem of one step's operations, or undefined when they are all valid. */
function stepProblem(step: IPartMigration, events: boolean): string | undefined {
  if (!Array.isArray(step.ops)) return partMigrationRuleText.steps
  for (let i = 0; i < step.ops.length; i += 1)
    if (!isMigrationOp(step.ops[i], events)) return partMigrationRuleText.op(step.from, i)
  return undefined
}

/** Problem of the part's `major` and `migrations`, or undefined when valid. */
export function partMigrationProblem(config: IPartConfig): string | undefined {
  return migrationProblem(config, true)
}

/** Problem of the hook's `major` and `migrations` (no `renameEvent`), or undefined when valid. */
export function hookMigrationProblem(config: IHookConfig): string | undefined {
  return migrationProblem(config, false)
}

/** Problem of `major` and `migrations`, or undefined when valid; `events` allows `renameEvent`. */
function migrationProblem(config: IMajorConfig, events: boolean): string | undefined {
  /** Declared major. */
  const major = config.major ?? 1
  if (!isMajor(major)) return partMigrationRuleText.major
  /** Declared steps. */
  const steps: unknown = config.migrations ?? []
  if (!Array.isArray(steps)) return partMigrationRuleText.steps
  /** Steps seen, by `from`. */
  const seen = new Set<number>()
  for (const step of steps as unknown[]) {
    if (!isRecord(step)) return partMigrationRuleText.steps
    if (!isMajor(step.from) || step.from >= major || seen.has(step.from))
      return partMigrationRuleText.extraStep(step.from)
    seen.add(step.from)
    /** Problem of the step's operations. */
    const problem = stepProblem(step as unknown as IPartMigration, events)
    if (problem !== undefined) return problem
  }
  for (let from = 1; from < major; from += 1)
    if (!seen.has(from)) return partMigrationRuleText.missingStep(from)
  return undefined
}

/** Reports every part and hook whose `major` or `migrations` are invalid. */
export function checkPartMigrations(project: IProject, findings: IFinding[]): void {
  for (const unit of project.units.values()) {
    /** Part config of the unit. */
    const part = partConfigOf(unit)
    /** Problem of a part definition. */
    const partProblem = part === undefined ? undefined : partMigrationProblem(part)
    if (partProblem !== undefined)
      findings.push({
        level: 'error',
        path: unit.path,
        code: HostErrorCode.PART_MIGRATION_INVALID,
        message: `[${HostErrorCode.PART_MIGRATION_INVALID}] ${hostErrorText.partMigrationInvalid(unit.id, partProblem)}`
      })
    /** Hook config of the unit. */
    const hook = hookConfigOf(unit)
    /** Problem of a hook definition. */
    const hookProblem = hook === undefined ? undefined : hookMigrationProblem(hook)
    if (hookProblem !== undefined)
      findings.push({
        level: 'error',
        path: unit.path,
        code: HostErrorCode.HOOK_MIGRATION_INVALID,
        message: `[${HostErrorCode.HOOK_MIGRATION_INVALID}] ${hostErrorText.hookMigrationInvalid(unit.id, hookProblem)}`
      })
  }
}

/** Current major of the hook `ref` resolves to, or undefined when it does not resolve. */
export function currentHookMajorOf(project: IProject, ref: string): number | undefined {
  /** Resolved hook unit. */
  const unit = resolveHookUnit(project.units, ref)
  if (unit === undefined) return undefined
  /** Declared major of the hook. */
  const major = hookConfigOf(unit)?.major ?? 1
  return isMajor(major) ? major : undefined
}

/** Address of hook entry `as` on the node at `address`. */
export function hookEntryAddress(address: string, as: string): string {
  return `${address}#hook:${as}`
}

/** Current major of the part `ref` resolves to, or undefined when it does not resolve. */
export function currentMajorOf(project: IProject, ref: string): number | undefined {
  /** Resolution of the reference. */
  const resolved = resolvePartId(project, ref)
  if (resolved.status !== 'found') return undefined
  /** Declared major of the part. */
  const major = partConfigOf(resolved.unit)?.major ?? 1
  return isMajor(major) ? major : undefined
}

/** Finding for `node` when its `partMajor` does not match its part, or undefined. */
function nodeMajorFinding(project: IProject, page: IPage, node: IPageNode): IFinding | undefined {
  if (node.part === undefined) return undefined
  /** Current major of the node's part. */
  const current = currentMajorOf(project, node.part)
  if (current === undefined) return undefined
  /** Major the node was written for. */
  const written: unknown = node.partMajor ?? 1
  /** Address of the node. */
  const address = nodeKey(page.id, node.id)
  if (!isMajor(written) || written > current)
    return {
      level: 'error',
      path: page.path,
      address,
      code: HostErrorCode.PART_MAJOR_UNKNOWN,
      message: `[${HostErrorCode.PART_MAJOR_UNKNOWN}] ${hostErrorText.partMajorUnknown(node.id, node.part, written, current)}`
    }
  if (written < current)
    return {
      level: 'error',
      path: page.path,
      address,
      code: HostErrorCode.PART_MAJOR_OUTDATED,
      message: `[${HostErrorCode.PART_MAJOR_OUTDATED}] ${hostErrorText.partMajorOutdated(node.id, node.part, written, current)}`
    }
  return undefined
}

/** Reports every hook entry of `node` whose `major` does not match its hook. */
function checkHookMajors(
  project: IProject,
  page: IPage,
  node: IPageNode,
  findings: IFinding[]
): void {
  for (const entry of node.hooks ?? []) {
    /** Current major of the entry's hook. */
    const current = currentHookMajorOf(project, entry.use)
    if (current === undefined) continue
    /** Major the entry was written for. */
    const written: unknown = entry.major ?? 1
    /** Address of the entry. */
    const address = hookEntryAddress(nodeKey(page.id, node.id), entry.as)
    if (!isMajor(written) || written > current)
      findings.push({
        level: 'error',
        path: page.path,
        address,
        code: HostErrorCode.HOOK_MAJOR_UNKNOWN,
        message: `[${HostErrorCode.HOOK_MAJOR_UNKNOWN}] ${hostErrorText.hookMajorUnknown(node.id, entry.as, entry.use, written, current)}`
      })
    else if (written < current)
      findings.push({
        level: 'error',
        path: page.path,
        address,
        code: HostErrorCode.HOOK_MAJOR_OUTDATED,
        message: `[${HostErrorCode.HOOK_MAJOR_OUTDATED}] ${hostErrorText.hookMajorOutdated(node.id, entry.as, entry.use, written, current)}`
      })
  }
}

/** Reports every node under `node` whose `partMajor` or hook entry majors do not match. */
function checkNodeMajors(
  project: IProject,
  page: IPage,
  node: IPageNode,
  findings: IFinding[]
): void {
  /** Finding of this node. */
  const finding = nodeMajorFinding(project, page, node)
  if (finding !== undefined) findings.push(finding)
  checkHookMajors(project, page, node, findings)
  for (const child of childNodesOf(node)) checkNodeMajors(project, page, child, findings)
}

/** Reports every node of `page` whose `partMajor` or hook entry majors do not match. */
export function checkPageMajors(project: IProject, page: IPage, findings: IFinding[]): void {
  checkNodeMajors(project, page, page.root, findings)
}

/**
 * Project fragments (`fragment:<id>`) and project layout trees (`layout:<id>`) seen as pages.
 * Library and plugin trees are read-only here, so they are left out.
 */
export function majorTrees(project: IProject): IPage[] {
  /** Trees as pages. */
  const trees: IPage[] = []
  for (const frag of project.fragments.values()) {
    if (frag.origin !== 'project' || frag.definition.root === undefined) continue
    trees.push({
      id: `${FRAGMENT_PAGE_PREFIX}${frag.id}`,
      path: frag.path,
      repoPath: frag.path,
      root: frag.definition.root
    })
  }
  for (const unit of project.units.values()) {
    if (unit.origin !== 'project') continue
    /** Layout tree as a page. */
    const page = layoutTreePage(unit)
    if (page !== undefined) trees.push(page)
  }
  return trees
}

/** Reports every node of project fragments and layout trees whose majors do not match. */
export function checkTreeMajors(project: IProject, findings: IFinding[]): void {
  for (const tree of majorTrees(project)) checkPageMajors(project, tree, findings)
}

/**
 * Current major of every part and hook unit, by unit address, with the count of page, fragment and
 * layout-tree usages (nodes or hook entries) written for an older major.
 */
export function materialMajors(project: IProject): Map<string, IMaterialMajor> {
  /** Majors by unit address. */
  const majors = new Map<string, { major: number; outdatedUsages: number }>()
  for (const unit of project.units.values()) {
    /** Declared major of a part or hook. */
    const declared = (partConfigOf(unit) ?? hookConfigOf(unit))?.major ?? 1
    if (unit.kind === 'part' || unit.kind === 'hook')
      majors.set(unitKey(unit.kind, unit.id), {
        major: isMajor(declared) ? declared : 1,
        outdatedUsages: 0
      })
  }
  for (const page of project.pages) countOutdated(project, page.root, majors)
  for (const tree of majorTrees(project)) countOutdated(project, tree.root, majors)
  return majors
}

/** Adds the outdated usages under `node` to `majors`. */
function countOutdated(
  project: IProject,
  node: IPageNode,
  majors: Map<string, { major: number; outdatedUsages: number }>
): void {
  if (node.part !== undefined) {
    /** Resolution of the node's part. */
    const resolved = resolvePartId(project, node.part)
    if (resolved.status === 'found')
      countIfOutdated(majors.get(unitKey('part', resolved.unit.id)), node.partMajor)
  }
  for (const entry of node.hooks ?? []) {
    /** Resolved hook unit. */
    const hook = resolveHookUnit(project.units, entry.use)
    if (hook !== undefined) countIfOutdated(majors.get(unitKey('hook', hook.id)), entry.major)
  }
  for (const child of childNodesOf(node)) countOutdated(project, child, majors)
}

/** Counts one usage written for `written` (1 when left out) when it is behind `entry.major`. */
function countIfOutdated(
  entry: { major: number; outdatedUsages: number } | undefined,
  written: unknown
): void {
  /** Major of the usage. */
  const major: unknown = written ?? 1
  if (entry !== undefined && isMajor(major) && major < entry.major) entry.outdatedUsages += 1
}

/**
 * Copy of the inserted node `node` (a raw page node object) in which every node without `partMajor`
 * whose part is above major 1 records that major. Children and slot nodes are walked; other fields
 * are copied unchanged.
 */
export function stampPartMajors(project: IProject, node: unknown): unknown {
  if (!isRecord(node)) return node
  /** Copy of the node. */
  const copy: Record<string, unknown> = { ...node }
  if (typeof copy.part === 'string' && copy.partMajor === undefined) {
    /** Current major of the node's part. */
    const current = currentMajorOf(project, copy.part)
    if (current !== undefined && current > 1) copy.partMajor = current
  }
  if (Array.isArray(copy.hooks)) copy.hooks = stampHooks(project, copy.hooks)
  if (Array.isArray(copy.children)) copy.children = stampChildren(project, copy.children)
  if (isRecord(copy.slots)) {
    /** Slot nodes with their majors recorded. */
    const slots: Record<string, unknown> = {}
    for (const [name, slot] of Object.entries(copy.slots))
      slots[name] = stampPartMajors(project, slot)
    copy.slots = slots
  }
  return copy
}

/** `children` with every node's part major recorded. */
function stampChildren(project: IProject, children: readonly unknown[]): unknown[] {
  /** Stamped children. */
  const out: unknown[] = []
  for (const child of children) out.push(stampPartMajors(project, child))
  return out
}

/** `hooks` with every entry without `major` whose hook is above major 1 recording that major. */
function stampHooks(project: IProject, hooks: readonly unknown[]): unknown[] {
  /** Stamped entries. */
  const out: unknown[] = []
  for (const entry of hooks) {
    /** Current major of the entry's hook. */
    const current =
      isRecord(entry) && typeof entry.use === 'string' && entry.major === undefined
        ? currentHookMajorOf(project, entry.use)
        : undefined
    out.push(
      current !== undefined && current > 1 ? { ...(entry as object), major: current } : entry
    )
  }
  return out
}
