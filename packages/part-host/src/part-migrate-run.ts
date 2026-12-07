/**
 * `migrateProject`: rewrites every node in pages, project fragments and project layout trees
 * written for an older major of its part, and every hook entry written for an older major of its
 * hook, with the declarative migration steps, then checks the rewritten project. All or nothing:
 * when a rewritten node brings a new contract error, no file is returned and the failing addresses
 * are. The function reads page, fragment and layout files but never writes them.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { checkProject, type IFinding } from './check.ts'
import type { IPartMigration, IPartMigrationOp } from './define.ts'
import { FRAGMENT_PAGE_PREFIX } from './edit-fragments.ts'
import { HostErrorCode } from './error-code.ts'
import { nodeKey } from './graph-types.ts'
import { childNodesOf } from './page-tree.ts'
import { layoutTreePage } from './node-layout.ts'
import {
  currentHookMajorOf,
  currentMajorOf,
  hookConfigOf,
  hookEntryAddress,
  hookMigrationProblem,
  partConfigOf,
  partMigrationProblem
} from './part-migrate.ts'
import { resolveHookUnit } from './scan-extras.ts'
import {
  resolvePartId,
  unitKey,
  type IFragmentUnit,
  type IPage,
  type IPageNode,
  type IProject,
  type IUnit
} from './scan.ts'
import { LayoutTreeSource } from './tree-rewrite.ts'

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
  hooks?: unknown
}

/** Mutable view of a node's hook entry while operations rewrite its `args`. */
type IMutableHookEntry = Record<string, unknown> & {
  use?: unknown
  as?: unknown
  args?: Record<string, unknown>
  major?: unknown
}

/** State shared while migrating one page tree. */
type IMigrationRun = {
  readonly project: IProject
  readonly pageId: string
  /** Addresses rewritten in this tree. */
  readonly migrated: string[]
  /** Addresses that cannot be migrated, with their reasons. */
  readonly failures: Map<string, IFinding[]>
  /** Findings of the unmigrated project that explain refusals, by address or path (`refusalKey`). */
  readonly reasons: ReadonlyMap<string, readonly IFinding[]>
  /** Migration steps by unit address (`part:<id>`, `hook:<id>`), built once per unit. */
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

/** Codes of the findings that explain why a usage cannot be migrated. */
const REFUSAL_CODES: ReadonlySet<string> = new Set([
  HostErrorCode.PART_MAJOR_UNKNOWN,
  HostErrorCode.PART_MIGRATION_INVALID,
  HostErrorCode.HOOK_MAJOR_UNKNOWN,
  HostErrorCode.HOOK_MIGRATION_INVALID
])

/** Index key of a finding: its address, or its file path when it names no address. */
function refusalKey(address: string | undefined, path: string): string {
  return address === undefined ? `path:${path}` : `address:${address}`
}

/** Findings of `before` that can explain a refusal, indexed once by `refusalKey`. */
function refusalReasons(before: readonly IFinding[]): Map<string, IFinding[]> {
  /** Findings by key. */
  const reasons = new Map<string, IFinding[]>()
  for (const finding of before) {
    if (finding.code === undefined || !REFUSAL_CODES.has(finding.code)) continue
    /** Key of the finding. */
    const key = refusalKey(finding.address, finding.path)
    /** Findings under the key so far. */
    const list = reasons.get(key)
    if (list === undefined) reasons.set(key, [finding])
    else list.push(finding)
  }
  return reasons
}

/**
 * Records a refusal of `address`, explained by the findings on that address and, when `path` is
 * given, the address-less findings on the material file `path`.
 */
function refuse(run: IMigrationRun, address: string, path?: string): void {
  run.failures.set(address, [
    ...(run.reasons.get(refusalKey(address, '')) ?? []),
    ...(path === undefined ? [] : (run.reasons.get(refusalKey(undefined, path)) ?? []))
  ])
}

/** Migrates `node` when it is behind its part, then walks its children. */
function migrateTree(run: IMigrationRun, node: IMutableNode): void {
  /** Typed view of the node. */
  const pageNode = node as unknown as IPageNode
  if (typeof pageNode.part === 'string') migrateIfOutdated(run, node, pageNode)
  if (Array.isArray(node.hooks))
    for (const entry of node.hooks as unknown[]) migrateHookEntry(run, pageNode, entry)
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
    refuse(run, address)
    return
  }
  if (written === current) return
  migrateNode(node, stepsOf(run, resolved.unit, config.migrations), written, current)
  run.migrated.push(address)
}

/** Migration steps of `unit` by `from`, built on first use. */
function stepsOf(
  run: IMigrationRun,
  unit: IUnit,
  migrations: readonly IPartMigration[] | undefined
): ReadonlyMap<number, IPartMigration> {
  /** Address of the unit. */
  const key = unitKey(unit.kind, unit.id)
  /** Cached steps. */
  let steps = run.steps.get(key)
  if (steps === undefined) {
    steps = stepsByFrom(migrations)
    run.steps.set(key, steps)
  }
  return steps
}

/** Rewrites hook entry `raw` of `pageNode` when it is behind its hook's major; records refusals. */
function migrateHookEntry(run: IMigrationRun, pageNode: IPageNode, raw: unknown): void {
  if (typeof raw !== 'object' || raw === null) return
  /** Entry being rewritten. */
  const entry = raw as IMutableHookEntry
  if (typeof entry.use !== 'string' || typeof entry.as !== 'string') return
  /** Resolved hook unit. */
  const unit = resolveHookUnit(run.project.units, entry.use)
  /** Hook config. */
  const config = unit === undefined ? undefined : hookConfigOf(unit)
  if (unit === undefined || config === undefined) return
  /** Address of the entry. */
  const address = hookEntryAddress(nodeKey(run.pageId, pageNode.id), entry.as)
  /** Major the entry was written for. */
  const written: unknown = entry.major ?? 1
  if (hookMigrationProblem(config) !== undefined) {
    if (written !== (config.major ?? 1)) refuse(run, address, unit.path)
    return
  }
  /** Current major of the hook. */
  const current = currentHookMajorOf(run.project, entry.use) ?? 1
  if (
    typeof written !== 'number' ||
    !Number.isInteger(written) ||
    written < 1 ||
    written > current
  ) {
    refuse(run, address)
    return
  }
  if (written === current) return
  /** Args seen as the props the operations rewrite. */
  const view: IMutableNode = entry.args === undefined ? {} : { props: entry.args }
  migrateNode(view, stepsOf(run, unit, config.migrations), written, current)
  if (view.props !== undefined) entry.args = view.props
  entry.major = current
  run.migrated.push(address)
}

/** Rewritten file and the checked copy of the migrated tree root, or undefined when unchanged. */
type ITreeRewrite = {
  readonly file: IMigratedPage
  readonly root: IPageNode
}

/** State shared by every tree of one `migrateProject` call. */
type IProjectRun = {
  readonly project: IProject
  readonly before: readonly IFinding[]
  /** Refusal reasons of `before`, indexed once (see `refusalReasons`). */
  readonly reasons: ReadonlyMap<string, readonly IFinding[]>
  readonly failures: Map<string, IFinding[]>
  readonly steps: Map<string, ReadonlyMap<number, IPartMigration>>
}

/**
 * Migrates `fileRoot` (the tree as read from its file, rewritten in place) and a copy of
 * `scannedRoot` (for the check) as tree `pageId`; the migrated addresses and the checked root, or
 * undefined when nothing changed.
 */
function migrateRoots(
  state: IProjectRun,
  pageId: string,
  fileRoot: IMutableNode,
  scannedRoot: IPageNode
): { readonly nodes: readonly string[]; readonly root: IPageNode } | undefined {
  /** Run over the file tree. */
  const run: IMigrationRun = { ...state, pageId, migrated: [] }
  migrateTree(run, fileRoot)
  if (run.migrated.length === 0) return undefined
  /** Scanned tree copy with the same rewrite, for the check. */
  const checked = structuredClone(scannedRoot) as unknown as IMutableNode
  migrateTree({ ...run, migrated: [], failures: new Map() }, checked)
  return { nodes: run.migrated, root: checked as unknown as IPageNode }
}

/** Migrates the JSON tree file `path` (a page or fragment) whose tree is `pageId`. */
function rewriteJsonTree(
  state: IProjectRun,
  path: string,
  pageId: string,
  scannedRoot: IPageNode
): ITreeRewrite | undefined {
  /** Raw tree file. */
  const raw = JSON.parse(readFileSync(join(state.project.root, path), 'utf8')) as {
    root: IMutableNode
  }
  /** Migration of the tree. */
  const migrated = migrateRoots(state, pageId, raw.root, scannedRoot)
  if (migrated === undefined) return undefined
  return {
    file: { path, text: `${JSON.stringify(raw, null, 2)}\n`, nodes: migrated.nodes },
    root: migrated.root
  }
}

/** Migrates the tree of layout `unit`, rewriting only the tree literal of its file. */
function rewriteLayoutTree(state: IProjectRun, unit: IUnit): ITreeRewrite | undefined {
  /** The layout tree as a page. */
  const page = layoutTreePage(unit)
  if (page === undefined) return undefined
  /** Tree rewritten in place for the file. */
  const fileRoot = structuredClone(page.root) as unknown as IMutableNode
  /** Migration of the tree. */
  const migrated = migrateRoots(state, page.id, fileRoot, page.root)
  if (migrated === undefined) return undefined
  /** Editable tree literal of the file. */
  const source = LayoutTreeSource.open(unit.file)
  if (source === undefined) return undefined
  return {
    file: {
      path: unit.path,
      text: source.render(fileRoot as unknown as IPageNode),
      nodes: migrated.nodes
    },
    root: migrated.root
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
 * Migrates every node and hook entry behind its material's major in pages, project fragments and
 * project layout trees. Returns the rewritten files when every migrated node passes the contract
 * check and no new error appears elsewhere; otherwise the failing addresses and nothing to write.
 * Usages beyond their material or using a material with invalid migrations are failures.
 */
export function migrateProject(project: IProject): IMigrateResult {
  /** Findings of the unmigrated project. */
  const before = checkProject(project)
  /** State shared by every tree. */
  const state: IProjectRun = {
    project,
    before,
    reasons: refusalReasons(before),
    failures: new Map(),
    steps: new Map()
  }
  /** Rewritten files. */
  const files: IMigratedPage[] = []
  /** Pages for the check, rewritten where needed. */
  const pages: IPage[] = []
  for (const page of project.pages) {
    /** Rewrite of the page. */
    const rewrite = rewriteJsonTree(state, page.path, page.id, page.root)
    pages.push(rewrite === undefined ? page : { ...page, root: rewrite.root })
    if (rewrite !== undefined) files.push(rewrite.file)
  }
  /** Fragments for the check, rewritten where needed. */
  const fragments = migrateFragments(state, files)
  /** Units for the check, layouts rewritten where needed. */
  const units = migrateLayouts(state, files)
  if (state.failures.size > 0) {
    /** Refused usages. */
    const failures: IMigrationFailure[] = []
    for (const [address, findings] of state.failures) failures.push({ address, findings })
    return { ok: false, failures }
  }
  if (files.length === 0) return { ok: true, pages: [] }
  /** Migrated addresses and the nodes holding migrated hook entries. */
  const migrated = new Set<string>()
  for (const file of files)
    for (const address of file.nodes) {
      migrated.add(address)
      migrated.add(address.split('#', 1)[0] as string)
    }
  /** Errors the rewrite brings. */
  const failures = blockingErrors(
    state.before,
    checkProject({ ...project, pages, fragments, units }),
    migrated
  )
  return failures.length > 0 ? { ok: false, failures } : { ok: true, pages: files }
}

/** Project fragments migrated into `files`; the fragment map for the check. */
function migrateFragments(
  state: IProjectRun,
  files: IMigratedPage[]
): ReadonlyMap<string, IFragmentUnit> {
  /** Fragments for the check. */
  const fragments = new Map(state.project.fragments)
  for (const frag of state.project.fragments.values()) {
    if (frag.origin !== 'project' || frag.definition.root === undefined) continue
    /** Rewrite of the fragment. */
    const rewrite = rewriteJsonTree(
      state,
      frag.path,
      `${FRAGMENT_PAGE_PREFIX}${frag.id}`,
      frag.definition.root
    )
    if (rewrite === undefined) continue
    files.push(rewrite.file)
    fragments.set(frag.id, { ...frag, definition: { ...frag.definition, root: rewrite.root } })
  }
  return fragments
}

/** Project layout trees migrated into `files`; the unit map for the check. */
function migrateLayouts(state: IProjectRun, files: IMigratedPage[]): ReadonlyMap<string, IUnit> {
  /** Units for the check. */
  const units = new Map(state.project.units)
  for (const [key, unit] of state.project.units) {
    if (unit.origin !== 'project' || unit.config.kind !== 'layout') continue
    /** Rewrite of the layout tree. */
    const rewrite = rewriteLayoutTree(state, unit)
    if (rewrite === undefined) continue
    files.push(rewrite.file)
    units.set(key, { ...unit, config: { ...unit.config, root: rewrite.root } } as IUnit)
  }
  return units
}
