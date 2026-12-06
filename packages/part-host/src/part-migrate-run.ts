/**
 * `migrateProject`: rewrites every page node written for an older major of its part with the part's
 * declarative migration steps, then checks the rewritten project. All or nothing: when a rewritten
 * node brings a new contract error, no page is returned and the failing addresses are. The function
 * reads page files but never writes them.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { checkProject, type IFinding } from './check.ts'
import type { IPartMigration, IPartMigrationOp } from './define.ts'
import { HostErrorCode } from './error-code.ts'
import { nodeKey } from './graph-types.ts'
import { childNodesOf } from './page-tree.ts'
import { currentMajorOf, partConfigOf, partMigrationProblem } from './part-migrate.ts'
import { resolvePartId, type IPage, type IPageNode, type IProject } from './scan.ts'

/** One rewritten page file: its project-relative path, new text and migrated node addresses. */
export type IMigratedPage = {
  readonly path: string
  readonly text: string
  readonly nodes: readonly string[]
}

/** Node that could not be migrated, with the findings that stop it. */
export type IMigrationFailure = {
  readonly address: string
  readonly findings: readonly IFinding[]
}

/** Result of `migrateProject`. */
export type IMigrateResult =
  | { readonly ok: true; readonly pages: readonly IMigratedPage[] }
  | { readonly ok: false; readonly failures: readonly IMigrationFailure[] }

/** Mutable view of a page node while operations rewrite it. */
type IMutableNode = Record<string, unknown> & {
  props?: Record<string, unknown>
  bind?: Record<string, unknown>
  on?: Record<string, unknown>
  agent?: { events?: unknown }
}

/** State shared while migrating one page tree. */
type IMigrationRun = {
  readonly project: IProject
  readonly pageId: string
  /** Addresses rewritten in this tree. */
  readonly migrated: string[]
  /** Addresses that cannot be migrated, with their reasons. */
  readonly failures: Map<string, IFinding[]>
  /** Findings of the unmigrated project, used to explain refusals. */
  readonly before: readonly IFinding[]
  /** Migration steps by part id, built once per part. */
  readonly steps: Map<string, ReadonlyMap<number, IPartMigration>>
}

/** Moves key `from` of `record` to `to` unless `to` is taken; `from` is always dropped. */
function renameKey(record: Record<string, unknown> | undefined, from: string, to: string): void {
  if (record === undefined || !Object.hasOwn(record, from) || from === to) return
  if (!Object.hasOwn(record, to)) record[to] = record[from]
  delete record[from]
}

/** Applies one migration operation to `node`. */
function applyOp(node: IMutableNode, op: IPartMigrationOp): void {
  if ('rename' in op) {
    renameKey(node.props, op.rename.from, op.rename.to)
    renameKey(node.bind, op.rename.from, op.rename.to)
  } else if ('remove' in op) {
    if (node.props !== undefined) delete node.props[op.remove.prop]
    if (node.bind !== undefined) delete node.bind[op.remove.prop]
  } else if ('default' in op) {
    /** Prop the default fills. */
    const prop = op.default.prop
    if (node.props?.[prop] !== undefined || node.bind?.[prop] !== undefined) return
    node.props ??= {}
    node.props[prop] = structuredClone(op.default.value)
  } else if ('mapValue' in op) {
    /** Current literal value. */
    const value = node.props?.[op.mapValue.prop]
    if (typeof value === 'string' && Object.hasOwn(op.mapValue.values, value) && node.props)
      node.props[op.mapValue.prop] = op.mapValue.values[value]
  } else {
    renameKey(node.on, op.renameEvent.from, op.renameEvent.to)
    renameAgentEvent(node, op.renameEvent.from, op.renameEvent.to)
  }
}

/** Renames `from` to `to` in the node's `agent.events`, dropping a repeat of `to`. */
function renameAgentEvent(node: IMutableNode, from: string, to: string): void {
  /** Declared agent events. */
  const events = node.agent?.events
  if (!Array.isArray(events) || node.agent === undefined) return
  /** Renamed events without repeats. */
  const out: unknown[] = []
  /** Names already kept. */
  const seen = new Set<unknown>()
  for (const event of events) {
    /** Event after the rename. */
    const name = event === from ? to : event
    if (seen.has(name)) continue
    seen.add(name)
    out.push(name)
  }
  node.agent.events = out
}

/** Applies the steps of `steps` from major `written` up to `current` to `node`. */
function migrateNode(
  node: IMutableNode,
  steps: ReadonlyMap<number, IPartMigration>,
  written: number,
  current: number
): void {
  for (let from = written; from < current; from += 1)
    for (const op of steps.get(from)?.ops ?? []) applyOp(node, op)
  node.partMajor = current
}

/** Steps of `migrations` keyed by `from`. */
function stepsByFrom(
  migrations: readonly IPartMigration[] | undefined
): Map<number, IPartMigration> {
  /** Steps by start major. */
  const steps = new Map<number, IPartMigration>()
  for (const step of migrations ?? []) steps.set(step.from, step)
  return steps
}

/** Records a refusal of `address` with the findings in `before` that explain it. */
function refuse(run: IMigrationRun, address: string, path: string): void {
  /** Findings naming the node or its part file. */
  const reasons: IFinding[] = []
  for (const finding of run.before)
    if (finding.address === address || (finding.address === undefined && finding.path === path))
      if (
        finding.code === HostErrorCode.PART_MAJOR_UNKNOWN ||
        finding.code === HostErrorCode.PART_MIGRATION_INVALID
      )
        reasons.push(finding)
  run.failures.set(address, reasons)
}

/** Migrates `node` when it is behind its part, then walks its children. */
function migrateTree(run: IMigrationRun, node: IMutableNode): void {
  /** Typed view of the node. */
  const pageNode = node as unknown as IPageNode
  if (typeof pageNode.part === 'string') migrateIfOutdated(run, node, pageNode)
  for (const child of childNodesOf(pageNode)) migrateTree(run, child as unknown as IMutableNode)
}

/** Rewrites `node` when its recorded major is behind its part; records refusals. */
function migrateIfOutdated(run: IMigrationRun, node: IMutableNode, pageNode: IPageNode): void {
  /** Resolved part. */
  const resolved = resolvePartId(run.project, pageNode.part as string)
  if (resolved.status !== 'found') return
  /** Part config. */
  const config = partConfigOf(resolved.unit)
  if (config === undefined) return
  /** Address of the node. */
  const address = nodeKey(run.pageId, pageNode.id)
  /** Major the node was written for. */
  const written: unknown = pageNode.partMajor ?? 1
  if (partMigrationProblem(config) !== undefined) {
    if (written !== (config.major ?? 1)) refuse(run, address, resolved.unit.path)
    return
  }
  /** Current major of the part. */
  const current = currentMajorOf(run.project, pageNode.part as string) ?? 1
  if (
    typeof written !== 'number' ||
    !Number.isInteger(written) ||
    written < 1 ||
    written > current
  ) {
    refuse(run, address, run.pageId)
    return
  }
  if (written === current) return
  /** Steps of the part, built on first use. */
  let steps = run.steps.get(resolved.unit.id)
  if (steps === undefined) {
    steps = stepsByFrom(config.migrations)
    run.steps.set(resolved.unit.id, steps)
  }
  migrateNode(node, steps, written, current)
  run.migrated.push(address)
}

/** Rewritten page file of `page` and the checked copy of the page, or undefined when unchanged. */
type IPageRewrite = {
  readonly file: IMigratedPage
  readonly page: IPage
}

/** Migrates the file and the scanned copy of `page`; undefined when nothing changed. */
function rewritePage(
  project: IProject,
  page: IPage,
  before: readonly IFinding[],
  failures: Map<string, IFinding[]>,
  steps: Map<string, ReadonlyMap<number, IPartMigration>>
): IPageRewrite | undefined {
  /** Raw page file. */
  const raw = JSON.parse(readFileSync(join(project.root, page.path), 'utf8')) as {
    root: IMutableNode
  }
  /** Run over the file tree. */
  const run: IMigrationRun = { project, pageId: page.id, migrated: [], failures, before, steps }
  migrateTree(run, raw.root)
  if (run.migrated.length === 0) return undefined
  /** Scanned page copy with the same rewrite, for the check. */
  const checked = structuredClone(page) as unknown as { root: IMutableNode }
  migrateTree({ ...run, migrated: [], failures: new Map() }, checked.root)
  return {
    file: { path: page.path, text: `${JSON.stringify(raw, null, 2)}\n`, nodes: run.migrated },
    page: checked as unknown as IPage
  }
}

/** Identity of a finding, to tell new findings from ones the project already had. */
function findingKey(finding: IFinding): string {
  return `${finding.code ?? ''}|${finding.path}|${finding.address ?? ''}|${finding.message}`
}

/** Migrated node `address` names (itself or a `#` part of it), or undefined. */
function migratedNodeOf(
  address: string | undefined,
  migrated: ReadonlySet<string>
): string | undefined {
  if (address === undefined) return undefined
  /** Node part of the address. */
  const node = address.split('#', 1)[0] as string
  return migrated.has(node) ? node : undefined
}

/**
 * Errors that stop the migration, grouped by address: every error on a migrated node (the result
 * must pass the check), and every error elsewhere that the project did not have before.
 */
function blockingErrors(
  before: readonly IFinding[],
  after: readonly IFinding[],
  migrated: ReadonlySet<string>
): IMigrationFailure[] {
  /** Keys of findings the project had before migrating. */
  const known = new Set<string>()
  for (const finding of before) known.add(findingKey(finding))
  /** Blocking errors by address. */
  const byAddress = new Map<string, IFinding[]>()
  for (const finding of after) {
    if (finding.level !== 'error') continue
    /** Migrated node the finding names. */
    const node = migratedNodeOf(finding.address, migrated)
    if (node === undefined && known.has(findingKey(finding))) continue
    /** Address the failure is listed under. */
    const address = node ?? finding.address ?? finding.path
    /** Findings already grouped under the address. */
    const group = byAddress.get(address)
    if (group === undefined) byAddress.set(address, [finding])
    else group.push(finding)
  }
  /** Failures in finding order. */
  const failures: IMigrationFailure[] = []
  for (const [address, findings] of byAddress) failures.push({ address, findings })
  return failures
}

/**
 * Migrates every page node behind its part's major. Returns the rewritten page files when every
 * migrated node passes the contract check and no new error appears elsewhere; otherwise the failing
 * addresses and nothing to write. Nodes beyond their part or using a part with invalid migrations
 * are failures.
 */
export function migrateProject(project: IProject): IMigrateResult {
  /** Findings of the project as it is. */
  const before = checkProject(project)
  /** Refusals found while walking. */
  const refusals = new Map<string, IFinding[]>()
  /** Rewritten files. */
  const files: IMigratedPage[] = []
  /** Pages for the check, rewritten where needed. */
  const pages: IPage[] = []
  /** Migration steps shared by every page. */
  const steps = new Map<string, ReadonlyMap<number, IPartMigration>>()
  for (const page of project.pages) {
    /** Rewrite of the page. */
    const rewrite = rewritePage(project, page, before, refusals, steps)
    pages.push(rewrite?.page ?? page)
    if (rewrite !== undefined) files.push(rewrite.file)
  }
  if (refusals.size > 0) {
    /** Refused nodes. */
    const failures: IMigrationFailure[] = []
    for (const [address, findings] of refusals) failures.push({ address, findings })
    return { ok: false, failures }
  }
  if (files.length === 0) return { ok: true, pages: [] }
  /** Migrated addresses. */
  const migrated = new Set<string>()
  for (const file of files) for (const address of file.nodes) migrated.add(address)
  /** Errors the rewrite brings. */
  const failures = blockingErrors(before, checkProject({ ...project, pages }), migrated)
  return failures.length > 0 ? { ok: false, failures } : { ok: true, pages: files }
}
