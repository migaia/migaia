import {
  applyPatch,
  artifactKey,
  auditTargets,
  ChangesetStatus,
  checkBase,
  hashBytes,
  descriptorView,
  isModuleName,
  mergeBlueprint,
  parseBlueprint,
  parseSnapshot,
  type IAuditTarget,
  type IBlueprint,
  type IChangeset,
  type IChangesetArtifact,
  type IChangesetResult,
  type IDescriptor,
  type IIssue,
  type IMergeConflict,
  type IPartSnapshot
} from '@migaia/part-contract'
import type { IDraftConflict, IDraftModule, IDraftRecord, IStoredContent } from './records.ts'
import { buildDraftModule } from './remote-build.ts'
import { applySeverity, type IRuleSeverities } from './rule-policy.ts'
import { putScopedBytes, type ICatalogKv } from './store.ts'
import { CatalogRule, StoreKey } from './text.ts'
import { blueprintIssues } from './validate.ts'

export type { IDraftConflict, IDraftModule } from './records.ts'

/** Draft as returned to clients: every item with its catalog-computed hash. */
export type IDraftView = {
  readonly blueprints: readonly {
    readonly id: string
    readonly hash: string
    readonly document: IBlueprint
  }[]
  readonly modules: readonly (IDraftModule & { readonly hash: string })[]
}

/** Empty draft of a new project. */
export function emptyDraft(): IDraftRecord {
  return { version: 0, conflicts: [], blueprints: [], modules: [], pins: {} }
}

/** UTF-8 bytes of a string. */
function utf8(text: string): Uint8Array {
  return new TextEncoder().encode(text)
}

/** Catalog hash of a draft blueprint: `hashBytes` of its JSON text. */
export function blueprintHash(document: unknown): Promise<string> {
  return hashBytes(utf8(JSON.stringify(document)))
}

/** Catalog hash of a draft module: its source bytes, or its built id without source. */
export function moduleHash(module: IDraftModule): Promise<string> {
  return module.source === undefined
    ? Promise.resolve(module.built.id)
    : hashBytes(utf8(module.source))
}

/** Parsed snapshot of a stored hash, or undefined when it was never stored. */
export async function snapshotOf(
  kv: ICatalogKv,
  prefix: string,
  hash: string
): Promise<IPartSnapshot | undefined> {
  /** Stored bytes. */
  const bytes = await kv.bytes(StoreKey.p.snapshot(prefix, hash))
  return bytes === null ? undefined : parseSnapshot(bytes)
}

/** Content of a snapshot: its blueprints, its modules with recorded sources and no locks. */
export async function contentFromSnapshot(
  kv: ICatalogKv,
  prefix: string,
  hash: string
): Promise<IStoredContent> {
  /** Snapshot. */
  const snapshot = (await snapshotOf(kv, prefix, hash)) as IPartSnapshot
  /** Recorded sources by module name. */
  const sources = new Map(
    (
      (await kv.json<{ name: string; source: string }[]>(StoreKey.p.sources(prefix, hash))) ?? []
    ).map((entry) => [entry.name, entry.source])
  )
  return {
    blueprints: snapshot.blueprints.map((document) => ({ id: document.id, document })),
    modules: snapshot.lock.modules.map((built) => {
      /** Recorded source of the module. */
      const source = sources.get(built.name)
      return source === undefined
        ? { name: built.name, built }
        : { name: built.name, source, built }
    }),
    pins: {}
  }
}

/** Current draft record, or an empty one. */
export async function loadDraft(kv: ICatalogKv, prefix: string): Promise<IDraftRecord> {
  return (await kv.json<IDraftRecord>(StoreKey.p.draft(prefix))) ?? emptyDraft()
}

/** Draft with hashes for clients. */
export async function draftView(draft: IStoredContent): Promise<IDraftView> {
  return {
    blueprints: await Promise.all(
      draft.blueprints.map(async (entry) => ({
        ...entry,
        hash: await blueprintHash(entry.document)
      }))
    ),
    modules: await Promise.all(
      draft.modules.map(async (module) => ({ ...module, hash: await moduleHash(module) }))
    )
  }
}

/** Issue reported for an artifact the catalog refuses before any rule runs. */
function artifactIssue(path: string, rule: string, basis: string): IIssue {
  return {
    address: '',
    facet: 'changeset',
    path,
    code: rule,
    rule,
    messageKey: rule,
    severity: 'error',
    basis
  }
}

/** Working state of one changeset: copies of the draft lists and the new module bytes. */
type IWorking = {
  readonly blueprints: Map<string, IBlueprint>
  readonly modules: Map<string, IDraftModule>
  readonly bytes: Map<string, Uint8Array>
  readonly targets: IAuditTarget[]
}

/** One artifact's outcome. */
type IOutcome = { readonly status: ChangesetStatus; readonly issues: readonly IIssue[] }

/** Context of one changeset: the draft, base descriptors and the project directory for builds. */
type IChangesetContext = {
  readonly descriptors: readonly IDescriptor[]
  readonly projectDir: string | undefined
  readonly severity: IRuleSeverities
  readonly signal?: AbortSignal
  readonly working: IWorking
  /** Cached descriptor view invalidated whenever draft modules change. */
  descriptorCache?: ReturnType<typeof descriptorView>
}

/** Current catalog hash of an artifact's target, or null when it does not exist. */
async function currentHash(
  context: IChangesetContext,
  artifact: IChangesetArtifact
): Promise<string | null> {
  /** Target kind and key. */
  const isBlueprint =
    artifact.kind === 'blueprint' || (artifact.kind === 'remove' && artifact.target === 'blueprint')
  /** Key of the target. */
  const key = artifactKey(artifact)
  if (isBlueprint) {
    /** Current document. */
    const document = context.working.blueprints.get(key)
    return document === undefined ? null : blueprintHash(document)
  }
  /** Current module. */
  const module = context.working.modules.get(key)
  return module === undefined ? null : moduleHash(module)
}

/** Descriptors the rules see: base snapshot descriptors plus stubs for draft module exports. */
function ruleDescriptors(context: IChangesetContext): IDescriptor[] {
  /** Known ids. */
  const ids = new Set(context.descriptors.map((descriptor) => descriptor.id))
  /** Result list. */
  const list = [...context.descriptors]
  for (const module of context.working.modules.values())
    for (const entry of module.built.exports)
      if (!ids.has(entry.id)) {
        ids.add(entry.id)
        list.push({ kind: entry.kind, id: entry.id })
      }
  return list
}

/**
 * Document after a patch. A single `add` or `replace` at the root pointer `''` sets the whole
 * document (how a new blueprint is created); everything else goes through `applyPatch`.
 */
function patched(
  before: IBlueprint | undefined,
  patch: Extract<IChangesetArtifact, { kind: 'blueprint' }>['patch']
): unknown {
  /** Only operation, when there is one. */
  const only = patch.length === 1 ? patch[0] : undefined
  if (only !== undefined && only.path === '' && (only.op === 'add' || only.op === 'replace'))
    return only.value
  return applyPatch(before ?? null, patch)
}

/** Error-severity rule issues of one blueprint document against `view`. */
function blueprintErrorIssues(
  document: IBlueprint,
  view: ReturnType<typeof descriptorView>,
  severity: IRuleSeverities
): IIssue[] {
  return applySeverity(blueprintIssues(document, view), severity).filter(
    (issue) => issue.severity === 'error'
  )
}

/** Applies a blueprint artifact to the working copy. */
function applyBlueprint(
  context: IChangesetContext,
  artifact: Extract<IChangesetArtifact, { kind: 'blueprint' }>
): IOutcome {
  /** Current document. */
  const before = context.working.blueprints.get(artifact.id)
  /** Patched document. */
  let after: IBlueprint
  try {
    after = parseBlueprint(patched(before, artifact.patch)) as IBlueprint
  } catch (error) {
    /** Code of the failure, avoiding `'undefined'` on generic patch errors. */
    const rawCode = (error as { code?: unknown }).code
    /** Normalized rule code for reporting. */
    const issueCode =
      rawCode === 'PATCH_OP_UNSUPPORTED'
        ? CatalogRule.patchOp
        : typeof rawCode === 'string' && rawCode.length > 0
          ? rawCode
          : CatalogRule.patchOp
    return {
      status: ChangesetStatus.rejected,
      issues: [artifactIssue(artifact.id, issueCode, String((error as Error).message))]
    }
  }
  if (after.id !== artifact.id)
    return {
      status: ChangesetStatus.rejected,
      issues: [
        artifactIssue(
          artifact.id,
          CatalogRule.patchOp,
          `blueprint id ${after.id} != ${artifact.id}`
        )
      ]
    }
  /** Cached descriptor view built once per module-state snapshot. */
  const view = (context.descriptorCache ??= descriptorView(ruleDescriptors(context)))
  /** Rule errors against the base descriptors and draft modules. */
  const issues = blueprintErrorIssues(after, view, context.severity)
  if (issues.length > 0) return { status: ChangesetStatus.rejected, issues }
  context.working.blueprints.set(artifact.id, after)
  for (const target of auditTargets(before, after))
    context.working.targets.push({ ...target, blueprint: artifact.id })
  return { status: ChangesetStatus.accepted, issues: [] }
}

/** Builds a module artifact and applies it to the working copy. */
async function applyModule(
  context: IChangesetContext,
  artifact: Extract<IChangesetArtifact, { kind: 'module' }>
): Promise<IOutcome> {
  if (!isModuleName(artifact.name))
    return {
      status: ChangesetStatus.rejected,
      issues: [artifactIssue(artifact.name, CatalogRule.moduleName, artifact.name)]
    }
  if (context.projectDir === undefined)
    return {
      status: ChangesetStatus.rejected,
      issues: [artifactIssue(artifact.name, CatalogRule.remoteBuild, 'no --project-dir')]
    }
  /** Build result. */
  const built = await buildDraftModule(
    context.projectDir,
    artifact.name,
    artifact.source,
    context.signal
  )
  if (built.module === undefined) return { status: ChangesetStatus.rejected, issues: built.issues }
  /** Draft reference served from the draft module route. */
  const ref = { ...built.module, url: `drafts/${built.module.url}` }
  context.working.modules.set(artifact.name, {
    name: artifact.name,
    source: artifact.source,
    built: ref
  })
  context.descriptorCache = undefined
  context.working.bytes.set(built.module.url.slice('m/'.length), built.bytes as Uint8Array)
  context.working.targets.push({ module: artifact.name })
  return { status: ChangesetStatus.accepted, issues: [] }
}

/** Applies one artifact after its base check. */
async function applyArtifact(
  context: IChangesetContext,
  artifact: IChangesetArtifact
): Promise<IOutcome> {
  if (checkBase(await currentHash(context, artifact), artifact) === ChangesetStatus.conflict)
    return { status: ChangesetStatus.conflict, issues: [] }
  if (artifact.kind === 'blueprint') return applyBlueprint(context, artifact)
  if (artifact.kind === 'module') return applyModule(context, artifact)
  if (artifact.target === 'blueprint') context.working.blueprints.delete(artifact.key)
  else {
    context.working.modules.delete(artifact.key)
    context.descriptorCache = undefined
  }
  context.working.targets.push(
    artifact.target === 'blueprint' ? { blueprint: artifact.key } : { module: artifact.key }
  )
  return { status: ChangesetStatus.accepted, issues: [] }
}

/** Result of a processed changeset and, when accepted, the draft to write. */
export type IChangesetOutcome = {
  readonly result: IChangesetResult
  readonly draft?: IStoredContent
  readonly bytes: ReadonlyMap<string, Uint8Array>
  readonly targets: readonly IAuditTarget[]
}

/**
 * Processes a changeset against the draft in artifact order. Any rejected or conflicting artifact
 * makes the whole changeset not apply; accepted ones are then reported as `skipped`.
 */
export async function processChangeset(
  draft: IStoredContent,
  artifacts: IChangeset['artifacts'],
  options: {
    readonly descriptors: readonly IDescriptor[]
    readonly projectDir: string | undefined
    readonly severity: IRuleSeverities
    readonly signal?: AbortSignal
  }
): Promise<IChangesetOutcome> {
  /** Working copy. */
  const working: IWorking = {
    blueprints: new Map(draft.blueprints.map((entry) => [entry.id, entry.document])),
    modules: new Map(draft.modules.map((module) => [module.name, module])),
    bytes: new Map(),
    targets: []
  }
  /** Context of this changeset. */
  const context: IChangesetContext = {
    descriptors: options.descriptors,
    projectDir: options.projectDir,
    severity: options.severity,
    ...(options.signal === undefined ? {} : { signal: options.signal }),
    working
  }
  /** Pre-existing blueprint ids with errors before this changeset (only computed if modules change). */
  const hasModuleChange = artifacts.some(
    (artifact) =>
      artifact.kind === 'module' || (artifact.kind === 'remove' && artifact.target === 'module')
  )
  /** Blueprints already failing before this changeset when a module change forces revalidation. */
  const preExistingBroken = new Set<string>()
  if (hasModuleChange) {
    /** Initial descriptor view before any artifact changes modules. */
    const initialView = descriptorView(ruleDescriptors(context))
    for (const entry of draft.blueprints)
      if (blueprintErrorIssues(entry.document, initialView, options.severity).length > 0)
        preExistingBroken.add(entry.id)
  }
  /** Outcomes in artifact order. */
  const outcomes: IOutcome[] = []
  /** Blueprints added or updated in this changeset, and last module-changing artifact index. */
  const touchedBlueprints = new Set<string>()
  /** Index of the last module add/update/remove artifact, used to report broken blueprint rules. */
  let lastModuleIndex = -1
  for (let index = 0; index < artifacts.length; index += 1) {
    /** Current artifact. */
    const artifact = artifacts[index] as IChangesetArtifact
    if (artifact.kind === 'blueprint') touchedBlueprints.add(artifact.id)
    if (artifact.kind === 'module' || (artifact.kind === 'remove' && artifact.target === 'module'))
      lastModuleIndex = index
    outcomes.push(await applyArtifact(context, artifact))
  }
  if (
    lastModuleIndex >= 0 &&
    outcomes.every((outcome) => outcome.status === ChangesetStatus.accepted)
  ) {
    /** Final descriptor view reflecting every module addition, edit, and removal. */
    const finalView = (context.descriptorCache ??= descriptorView(ruleDescriptors(context)))
    /** Accumulated rule errors uncovered by the final module set. */
    const brokenIssues: IIssue[] = []
    for (const [id, document] of context.working.blueprints) {
      if (!touchedBlueprints.has(id) && preExistingBroken.has(id)) continue
      for (const issue of blueprintErrorIssues(document, finalView, context.severity))
        brokenIssues.push(issue)
    }
    if (brokenIssues.length > 0)
      outcomes[lastModuleIndex] = { status: ChangesetStatus.rejected, issues: brokenIssues }
  }
  /** Whether every artifact was accepted. */
  const ok = outcomes.every((outcome) => outcome.status === ChangesetStatus.accepted)
  /** Next draft when accepted. */
  const next: IStoredContent = {
    pins: draft.pins,
    blueprints: [...working.blueprints].map(([id, document]) => ({ id, document })),
    modules: [...working.modules.values()]
  }
  /** Result per artifact. */
  const results = await Promise.all(
    artifacts.map(async (artifact, index) => {
      /** Outcome of the artifact. */
      const outcome = outcomes[index] as IOutcome
      /** Status after the all-or-nothing rule. */
      const status =
        !ok && outcome.status === ChangesetStatus.accepted
          ? ChangesetStatus.skipped
          : outcome.status
      /** New hash of an applied artifact. */
      const hash = ok ? await currentHash(context, artifact) : null
      return {
        key: artifactKey(artifact),
        status,
        issues: outcome.issues,
        ...(hash === null ? {} : { hash })
      }
    })
  )
  return ok
    ? {
        result: { ok, artifacts: results },
        draft: next,
        bytes: working.bytes,
        targets: working.targets
      }
    : { result: { ok, artifacts: results }, bytes: new Map(), targets: working.targets }
}

/** Writes draft module bytes (named by content hash, so rewriting is harmless). */
export async function writeModuleBytes(
  kv: ICatalogKv,
  prefix: string,
  bytes: ReadonlyMap<string, Uint8Array>
): Promise<void> {
  for (const [file, value] of bytes)
    await putScopedBytes(kv, prefix, StoreKey.p.draftModule(prefix, file), value)
}

/** JSON text of a value for equality, `undefined` for absent items. */
function same(first: unknown, second: unknown): boolean {
  return JSON.stringify(first) === JSON.stringify(second)
}

/** Rebase decision of one item: the value to keep (undefined = absent) or a conflict. */
type IRebaseItem<T> = { readonly value?: T; readonly conflict?: true }

/**
 * Per-item rebase rule shared by blueprints and modules: untouched draft items take the new
 * version; draft-only changes stay; both-changed items merge (blueprints) or must be identical.
 */
function rebaseItem<T>(
  base: T | undefined,
  draft: T | undefined,
  next: T | undefined,
  merge: (b: T, d: T, n: T) => IRebaseItem<T>
): IRebaseItem<T> {
  if (same(draft, base)) return next === undefined ? {} : { value: next }
  if (same(next, base) || same(next, draft)) return draft === undefined ? {} : { value: draft }
  if (base !== undefined && draft !== undefined && next !== undefined)
    return merge(base, draft, next)
  return { conflict: true }
}

/** JSON Pointer of one merge conflict inside the merged blueprint document. */
function conflictPointer(conflict: IMergeConflict): string {
  if (conflict.facet === 'node') return conflict.path
  if (conflict.facet === 'tag' || conflict.facet === 'template' || conflict.facet === 'children')
    return `${conflict.path}/${conflict.facet}`
  if (conflict.facet === 'template.node') return `${conflict.path}/template/node`
  if (conflict.facet.startsWith('slots.'))
    return `${conflict.path}/facets/slots/${conflict.facet.slice('slots.'.length)}`
  return `${conflict.path}/facets/${conflict.facet}`
}

/** Blueprint merge for rebase: a clean merge takes the merged document. */
function mergeDocuments(
  base: IBlueprint,
  draft: IBlueprint,
  next: IBlueprint,
  conflicts: IDraftConflict[]
): IRebaseItem<IBlueprint> {
  /** Merge result. */
  const merged = mergeBlueprint(base, draft, next)
  if (merged.conflicts.length === 0) return { value: merged.merged }
  for (const conflict of merged.conflicts)
    conflicts.push({
      blueprint: base.id,
      address: conflict.address,
      facet: conflict.facet,
      pointer: conflictPointer(conflict)
    })
  return { conflict: true }
}

/** Comparable content of a module: its source, or its built id without source. */
function moduleContent(module: IDraftModule | undefined): string | undefined {
  return module === undefined ? undefined : (module.source ?? module.built.id)
}

/** Result of a rebase: the next draft content and base, or the conflicts that kept it. */
export type IRebaseResult = {
  readonly content: IStoredContent
  readonly base?: { readonly snapshot: string; readonly tag: string }
  readonly conflicts: readonly IDraftConflict[]
}

/** Indexes one content side's blueprints by id. */
function blueprintMapOf(side: IStoredContent): Map<string, IBlueprint> {
  return new Map(side.blueprints.map((entry) => [entry.id, entry.document]))
}

/** Indexes one content side's modules by name. */
function moduleMapOf(side: IStoredContent): Map<string, IDraftModule> {
  return new Map(side.modules.map((module) => [module.name, module]))
}

/**
 * Rebases the draft when the dev pointer moves from S to S′ (a draft without a base rebases from an
 * empty content). Clean results take S′ as base and clear conflicts; any conflict keeps the draft
 * content and base unchanged with the conflicts listed. Linear in the three contents.
 */
export async function rebaseDraft(
  kv: ICatalogKv,
  prefix: string,
  draft: IDraftRecord,
  nextHash: string
): Promise<IRebaseResult> {
  /** Next snapshot. */
  const nextSnapshot = (await snapshotOf(kv, prefix, nextHash)) as IPartSnapshot
  /** Next base. */
  const nextBase = { snapshot: nextHash, tag: nextSnapshot.lock.tag }
  if (draft.base?.snapshot === nextHash)
    return { content: draft, base: draft.base, conflicts: draft.conflicts }
  /** Base and next contents. */
  const base: IStoredContent =
    draft.base === undefined
      ? { blueprints: [], modules: [], pins: {} }
      : await contentFromSnapshot(kv, prefix, draft.base.snapshot)
  const next = await contentFromSnapshot(kv, prefix, nextHash)
  /** Conflicts found. */
  const conflicts: IDraftConflict[] = []
  /** Blueprints by id for each side. */
  const maps = [base, draft, next].map(blueprintMapOf)
  /** Ids in next order, then draft-only. */
  const ids = new Set([
    ...(maps[2] as Map<string, IBlueprint>).keys(),
    ...(maps[1] as Map<string, IBlueprint>).keys()
  ])
  /** Rebased blueprints. */
  const blueprints: { id: string; document: IBlueprint }[] = []
  for (const id of ids) {
    /** Decision for the blueprint. */
    const item = rebaseItem(maps[0]?.get(id), maps[1]?.get(id), maps[2]?.get(id), (b, d, n) =>
      mergeDocuments(b, d, n, conflicts)
    )
    // Each id is visited once and a merge appends its node conflicts last, so checking the last
    // entry tells whether this blueprint already has one.
    if (item.conflict === true && conflicts.at(-1)?.blueprint !== id)
      conflicts.push({ blueprint: id })
    if (item.value !== undefined) blueprints.push({ id, document: item.value })
  }
  /** Modules by name for each side. */
  const modules = [base, draft, next].map(moduleMapOf)
  /** Names in next order, then draft-only. */
  const names = new Set([
    ...(modules[2] as Map<string, IDraftModule>).keys(),
    ...(modules[1] as Map<string, IDraftModule>).keys()
  ])
  /** Rebased modules. */
  const rebased: IDraftModule[] = []
  for (const name of names) {
    /** Contents of the three sides. */
    const [b, d, n] = modules.map((side) => side.get(name))
    /** Decision by content. */
    const item = rebaseItem(moduleContent(b), moduleContent(d), moduleContent(n), () => ({
      conflict: true
    }))
    if (item.conflict === true) conflicts.push({ module: name })
    else if (item.value !== undefined)
      rebased.push((item.value === moduleContent(d) ? d : n) as IDraftModule)
  }
  if (conflicts.length > 0)
    return {
      content: draft,
      ...(draft.base === undefined ? {} : { base: draft.base }),
      conflicts
    }
  return {
    content: { blueprints, modules: rebased, pins: draft.pins },
    base: nextBase,
    conflicts: []
  }
}
