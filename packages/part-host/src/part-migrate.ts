/**
 * Part majors and blueprint migration. A part declares the major of its props structure and one
 * declarative step per older major; page nodes record the major they were written for (`partMajor`,
 * 1 when left out). The contract check reports invalid definitions (`PART_MIGRATION_INVALID`) and
 * nodes behind or beyond their part (`PART_MAJOR_OUTDATED`, `PART_MAJOR_UNKNOWN`).
 */
import type { IFinding } from './check.ts'
import type { IPartConfig, IPartMigration } from './define.ts'
import { HostErrorCode } from './error-code.ts'
import { childNodesOf } from './page-tree.ts'
import { nodeKey } from './graph-types.ts'
import { resolvePartId, type IPage, type IPageNode, type IProject, type IUnit } from './scan.ts'
import { hostErrorText, partMigrationRuleText } from './text.ts'

/** Part config of `unit`, or undefined when the unit is not a part. */
export function partConfigOf(unit: IUnit): IPartConfig | undefined {
  return unit.config.kind === 'part' ? (unit.config as IPartConfig) : undefined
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

/** True when `op` is one known operation with fields of the right types. */
function isMigrationOp(op: unknown): boolean {
  if (!isRecord(op)) return false
  /** Operation names present on `op`. */
  const keys = Object.keys(op)
  if (keys.length !== 1) return false
  /** Fields of the operation. */
  const body = op[keys[0] as string]
  if (!isRecord(body)) return false
  switch (keys[0]) {
    case 'rename':
    case 'renameEvent':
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
function stepProblem(step: IPartMigration): string | undefined {
  if (!Array.isArray(step.ops)) return partMigrationRuleText.steps
  for (let i = 0; i < step.ops.length; i += 1)
    if (!isMigrationOp(step.ops[i])) return partMigrationRuleText.op(step.from, i)
  return undefined
}

/** Problem of the part's `major` and `migrations`, or undefined when valid. */
export function partMigrationProblem(config: IPartConfig): string | undefined {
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
    const problem = stepProblem(step as unknown as IPartMigration)
    if (problem !== undefined) return problem
  }
  for (let from = 1; from < major; from += 1)
    if (!seen.has(from)) return partMigrationRuleText.missingStep(from)
  return undefined
}

/** Reports every part whose `major` or `migrations` are invalid. */
export function checkPartMigrations(project: IProject, findings: IFinding[]): void {
  for (const unit of project.units.values()) {
    /** Part config of the unit. */
    const config = partConfigOf(unit)
    if (config === undefined) continue
    /** Problem of the definition. */
    const problem = partMigrationProblem(config)
    if (problem === undefined) continue
    findings.push({
      level: 'error',
      path: unit.path,
      code: HostErrorCode.PART_MIGRATION_INVALID,
      message: `[${HostErrorCode.PART_MIGRATION_INVALID}] ${hostErrorText.partMigrationInvalid(unit.id, problem)}`
    })
  }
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

/** Reports every node under `node` whose `partMajor` does not match its part. */
function checkNodeMajors(
  project: IProject,
  page: IPage,
  node: IPageNode,
  findings: IFinding[]
): void {
  /** Finding of this node. */
  const finding = nodeMajorFinding(project, page, node)
  if (finding !== undefined) findings.push(finding)
  for (const child of childNodesOf(node)) checkNodeMajors(project, page, child, findings)
}

/** Reports every node of `page` whose `partMajor` does not match its part. */
export function checkPageMajors(project: IProject, page: IPage, findings: IFinding[]): void {
  checkNodeMajors(project, page, page.root, findings)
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
