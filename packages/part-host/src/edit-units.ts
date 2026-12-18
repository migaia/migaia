/**
 * Contract-driven unit editing (`@migaia/part-host`):
 *
 * - `createUnit`: scaffolds a new `defineXXX` file with typed material stubs from its contract, or a
 *   new page (`page` kind: `pages/<id>.json` with its route and an empty root).
 * - `removeUnit`: refuses while referenced (listing all referrers with `UNIT_REFERENCED`); a page is
 *   removed the same way, except the last page of a project.
 * - `renameAddress`: atomically renames a unit file and updates every reference across pages and
 *   units.
 * - `runDryRunEdit`: executes any edit in an isolated temporary clone, returning unified file diffs
 *   and `checkProject` findings without mutating the real project on disk.
 */
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  unlinkSync,
  writeFileSync
} from 'node:fs'
import { basename, dirname, join, relative } from 'node:path'
import { parseAddress } from './address.ts'
import { checkProject, type IFinding } from './check.ts'
import { rewriteConfig } from './config-rewrite.ts'
import { fragmentFilePath, openFragmentFile, writeFragmentFile } from './edit-fragments.ts'
import { createHostError, HostErrorCode } from './error-code.ts'
import { buildGraph, queryImpact } from './graph.ts'
import { DEFINE_OF, isValidUnitId } from './scan-plugins.ts'
import { scanProject, unitKey } from './scan.ts'
import { STARTER_PLUGINS, starterConfigSource } from './starter-config.ts'
import { hostErrorText, PROJECT_CONFIG_FILE } from './text.ts'
import { UNIT_KIND_TO_FOLDER } from './unit-files.ts'

/** One file-level diff entry returned by `dryRun` edits. */
export type IDryRunFileDiff = {
  readonly file: string
  readonly status: 'added' | 'modified' | 'deleted'
  readonly before?: string
  readonly after?: string
}

/** Result returned by any edit tool invoked with `dryRun: true`. */
export type IDryRunResult = {
  readonly ok: boolean
  readonly dryRun: true
  readonly result: unknown
  readonly diffs: readonly IDryRunFileDiff[]
  readonly check: {
    readonly ok: boolean
    readonly problems: readonly string[]
    readonly findings: readonly IFinding[]
  }
}

/** Input payload for `createUnit`. */
export type ICreateUnitInput = {
  readonly kind: string
  readonly id: string
  readonly config?: Readonly<Record<string, unknown>>
}

/** Generates typed material stub source for a newly created unit from its contract config. */
function renderUnitStub(
  kind: string,
  id: string,
  config: Readonly<Record<string, unknown>>
): string {
  const callee = DEFINE_OF[kind]
  const cleanCfg: Record<string, unknown> = { ...config }
  delete cleanCfg.kind

  if (kind === 'effect') {
    const runName =
      typeof cleanCfg.run === 'string' && cleanCfg.run.length > 0 ? cleanCfg.run : 'run'
    cleanCfg.run = runName
    cleanCfg.reads = Array.isArray(cleanCfg.reads) ? cleanCfg.reads : []
    cleanCfg.writes = Array.isArray(cleanCfg.writes) ? cleanCfg.writes : []
    cleanCfg.resources = Array.isArray(cleanCfg.resources) ? cleanCfg.resources : []
    return [
      `import { defineEffect } from '@migaia/part-host'`,
      `import type { IProjectEffectContext } from '../.generated/project-types.d.ts'`,
      '',
      `/** Effect "${id}" handler bound to its declared contract. */`,
      `export async function ${runName}(_ctx: IProjectEffectContext<${JSON.stringify(id)}>): Promise<void> {`,
      `  // Implement effect logic using only declared stores, resources, and features.`,
      `}`,
      '',
      `export default ${callee}(${JSON.stringify(cleanCfg, null, 2)})`,
      ''
    ].join('\n')
  }

  if (kind === 'store') {
    const initialName =
      typeof cleanCfg.initial === 'string' && cleanCfg.initial.length > 0
        ? cleanCfg.initial
        : 'initial'
    cleanCfg.initial = initialName
    /** Reducer export the config names, which `dispatch` calls with each action. */
    const reducerName =
      typeof cleanCfg.reducer === 'string' && cleanCfg.reducer.length > 0
        ? cleanCfg.reducer
        : undefined
    return [
      `import { defineStore } from '@migaia/part-host'`,
      '',
      `/** Initial state for store "${id}". */`,
      `export const ${initialName} = {}`,
      '',
      ...(reducerName === undefined
        ? []
        : [
            `/** Next state of store "${id}" after \`action\`; unknown actions keep the state. */`,
            `export function ${reducerName}(state: typeof ${initialName}, action: { readonly type: string; readonly payload?: unknown }): typeof ${initialName} {`,
            `  void action`,
            `  return state`,
            `}`,
            ''
          ]),
      `export default ${callee}(${JSON.stringify(cleanCfg, null, 2)})`,
      ''
    ].join('\n')
  }

  if (kind === 'derive') {
    const computeName =
      typeof cleanCfg.compute === 'string' && cleanCfg.compute.length > 0
        ? cleanCfg.compute
        : 'compute'
    cleanCfg.compute = computeName
    cleanCfg.reads = Array.isArray(cleanCfg.reads) ? cleanCfg.reads : []
    return [
      `import { defineDerive } from '@migaia/part-host'`,
      `import type { IProjectDeriveDeps } from '../.generated/project-types.d.ts'`,
      '',
      `/** Pure projection "${id}" computed from declared store reads. */`,
      `export function ${computeName}(deps: IProjectDeriveDeps<${JSON.stringify(id)}>) {`,
      `  return deps`,
      `}`,
      '',
      `export default ${callee}(${JSON.stringify(cleanCfg, null, 2)})`,
      ''
    ].join('\n')
  }

  if (kind === 'theme') {
    const cfg = {
      default: 'dark',
      system: true,
      tokens: { dark: {}, light: {} },
      ...cleanCfg
    }
    return [
      `import { defineTheme } from '@migaia/part-host'`,
      '',
      `export default ${callee}(${JSON.stringify(cfg, null, 2)})`,
      ''
    ].join('\n')
  }

  return [
    `import { ${callee} } from '@migaia/part-host'`,
    '',
    `export default ${callee}(${JSON.stringify(cleanCfg, null, 2)})`,
    ''
  ].join('\n')
}

/** Text field `key` of `config` trimmed, when it is a non-empty string. */
function trimmedText(config: Readonly<Record<string, unknown>>, key: string): string | undefined {
  /** Raw value. */
  const value = config[key]
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined
}

/**
 * Page document of a new page `id`: `config.route` (`/<id>` when absent), an optional
 * `config.title`, and an empty column stack as root, the starting point people and agents fill.
 */
export function newPageDocument(
  id: string,
  config: Readonly<Record<string, unknown>> = {}
): Record<string, unknown> {
  /** Title given. */
  const title = trimmedText(config, 'title')
  return {
    id,
    route: trimmedText(config, 'route') ?? `/${id}`,
    ...(title === undefined ? {} : { title }),
    root: {
      id: `${id}-root`,
      part: 'shadcn:stack',
      props: { direction: 'column', gap: '4' },
      children: []
    }
  }
}

/**
 * Creates page `input.id` at `<projectRoot>/pages/<id>.json`; refuses an existing page. A project
 * with no `part.config.ts` also gets the starter config, so the page's root part resolves. `files`
 * lists every file written.
 */
function createPage(projectRoot: string, input: ICreateUnitInput) {
  const file = join(projectRoot, 'pages', `${input.id}.json`)
  if (existsSync(file)) {
    throw createHostError(HostErrorCode.UNIT_EXISTS, hostErrorText.unitExists(file))
  }
  /** Project config file, written only when the project has none. */
  const configFile = join(projectRoot, PROJECT_CONFIG_FILE)
  /** Whether this page brings the starter config. */
  const writesConfig = !existsSync(configFile)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, `${JSON.stringify(newPageDocument(input.id, input.config), null, 2)}\n`)
  if (writesConfig) writeFileSync(configFile, starterConfigSource(STARTER_PLUGINS))
  return {
    ok: true as const,
    command: 'create-unit' as const,
    address: `page:${input.id}`,
    file,
    files: writesConfig ? [file, configFile] : [file]
  }
}

/**
 * Creates a new unit module with typed material stubs under `<projectRoot>/<folder>/<id>.ts`, or a
 * page (`kind: 'page'`) at `<projectRoot>/pages/<id>.json`. `files` lists every file written.
 */
export function createUnit(projectRoot: string, input: ICreateUnitInput) {
  if (input.kind === 'page') {
    if (!isValidUnitId(input.id)) {
      throw createHostError(HostErrorCode.INVALID_UNIT_ID, hostErrorText.invalidUnitId(input.id))
    }
    return createPage(projectRoot, input)
  }
  const folder = UNIT_KIND_TO_FOLDER[input.kind]
  if (folder === undefined) {
    throw createHostError(
      HostErrorCode.EDIT_INVALID_COMMAND,
      hostErrorText.editInvalidCommand('create-unit', `unsupported unit kind "${input.kind}"`)
    )
  }
  if (!isValidUnitId(input.id)) {
    throw createHostError(HostErrorCode.INVALID_UNIT_ID, hostErrorText.invalidUnitId(input.id))
  }
  const ext = input.kind === 'part' || input.kind === 'layout' ? '.tsx' : '.ts'
  const file = join(projectRoot, folder, `${input.id}${ext}`)
  if (existsSync(file)) {
    throw createHostError(HostErrorCode.UNIT_EXISTS, hostErrorText.unitExists(file))
  }
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, renderUnitStub(input.kind, input.id, input.config ?? {}), 'utf8')
  return {
    ok: true as const,
    command: 'create-unit' as const,
    address: unitKey(input.kind, input.id),
    file,
    files: [file]
  }
}

/**
 * Removes an unreferenced unit file. Refuses with `UNIT_REFERENCED` (listing all referrers) when
 * any page node or unit still references `rawAddress`.
 */
export async function removeUnit(projectRoot: string, rawAddress: string) {
  const parsed = parseAddress(rawAddress)
  const project = await scanProject(projectRoot)
  const graph = buildGraph(project)
  const key = unitKey(parsed.kind, parsed.id)
  if (parsed.kind === 'page') return removePage(project, graph, key, parsed.id)
  /** File the address names. */
  const unit =
    parsed.kind === 'fragment'
      ? { file: openFragmentFile(projectRoot, parsed.id).file }
      : project.units.get(key)
  if (unit === undefined) {
    throw createHostError(
      HostErrorCode.EDIT_TARGET_NOT_FOUND,
      hostErrorText.editTargetNotFound(parsed.kind, parsed.id)
    )
  }
  const impact = queryImpact(graph, key)
  const referrers = (impact?.direct ?? []).map((d) => d.unit.key)
  if (referrers.length > 0) {
    const err = createHostError(
      HostErrorCode.UNIT_REFERENCED,
      hostErrorText.unitReferenced(key, referrers)
    )
    throw Object.assign(err, { address: key, referrers })
  }
  unlinkSync(unit.file)
  return { ok: true as const, command: 'remove-unit' as const, address: key, file: unit.file }
}

/**
 * Removes page `id` (graph key `key`) of `project`. Refuses a missing page, the last page (a
 * project always has one to open), and a page something still references (`UNIT_REFERENCED`).
 */
function removePage(
  project: Awaited<ReturnType<typeof scanProject>>,
  graph: ReturnType<typeof buildGraph>,
  key: string,
  id: string
) {
  /** Page to remove. */
  const page = project.pages.find((candidate) => candidate.id === id)
  if (page === undefined) {
    throw createHostError(
      HostErrorCode.EDIT_TARGET_NOT_FOUND,
      hostErrorText.editTargetNotFound('page', id)
    )
  }
  if (project.pages.length <= 1) {
    throw createHostError(
      HostErrorCode.EDIT_INVALID_COMMAND,
      hostErrorText.editInvalidCommand('remove-unit', `page "${id}" is the last page`)
    )
  }
  /** Units and pages that still point at the page. */
  const referrers = (queryImpact(graph, key)?.direct ?? []).map((d) => d.unit.key)
  if (referrers.length > 0) {
    const err = createHostError(
      HostErrorCode.UNIT_REFERENCED,
      hostErrorText.unitReferenced(key, referrers)
    )
    throw Object.assign(err, { address: key, referrers })
  }
  /** Page file; scanned pages name it relative to the project root. */
  const file = join(project.root, page.path)
  unlinkSync(file)
  return { ok: true as const, command: 'remove-unit' as const, address: key, file }
}

/**
 * Recursively rewrites store, effect, resource, derive, context, model, part and fragment
 * references in a JSON value.
 */
function rewriteJsonReferences(
  value: unknown,
  kind: string,
  oldId: string,
  newId: string
): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => rewriteJsonReferences(item, kind, oldId, newId))
  }
  if (value === null || typeof value !== 'object') return value
  const obj = value as Record<string, unknown>
  const next: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(obj)) {
    if (kind === 'store' && k === 'store' && v === oldId) {
      next[k] = newId
    } else if (kind === 'store' && (k === 'sectionStore' || k === 'stores')) {
      if (v === oldId) next[k] = newId
      else if (Array.isArray(v)) next[k] = v.map((s) => (s === oldId ? newId : s))
      else next[k] = v
    } else if (kind === 'effect' && (k === 'effect' || k === 'onMount') && v === oldId) {
      next[k] = newId
    } else if ((kind === 'derive' || kind === 'fragment') && k === kind && v === oldId) {
      next[k] = newId
    } else if (kind === 'context' && k === 'context' && v === oldId) {
      next[k] = newId
    } else if (kind === 'model' && k === 'model' && v === oldId) {
      next[k] = newId
    } else if (kind === 'part' && (k === 'part' || k === 'cell') && v === oldId) {
      next[k] = newId
    } else if (kind === 'resource' && k === 'resource' && typeof v === 'string') {
      next[k] =
        v === oldId ? newId : v.startsWith(`${oldId}.`) ? `${newId}${v.slice(oldId.length)}` : v
    } else {
      next[k] = rewriteJsonReferences(v, kind, oldId, newId)
    }
  }
  return next
}

/** Replaces references to `oldId` with `newId` in a unit's `reads`/`writes`/`resources`/`fields`. */
function rewriteUnitRefs(
  unitFile: string,
  unitConfig: Record<string, unknown>,
  kind: string,
  oldId: string,
  newId: string
): boolean {
  let changed = false
  const next: Record<string, unknown> = { ...unitConfig }
  delete next.kind
  if (kind === 'store') {
    for (const key of ['reads', 'writes'] as const) {
      const list = next[key]
      if (!Array.isArray(list)) continue
      const updated = list.map((item) => {
        if (item === oldId) {
          changed = true
          return newId
        }
        if (typeof item === 'string' && item.startsWith(`${oldId}.`)) {
          changed = true
          return `${newId}${item.slice(oldId.length)}`
        }
        return item
      })
      if (changed) next[key] = updated
    }
    if (unitConfig.kind === 'context' && next.fields && typeof next.fields === 'object') {
      const fields = { ...(next.fields as Record<string, { store: string; select: string }>) }
      for (const [fname, spec] of Object.entries(fields)) {
        if (spec.store === oldId) {
          fields[fname] = { ...spec, store: newId }
          changed = true
        }
      }
      if (changed) next.fields = fields
    }
  } else if (kind === 'resource' && Array.isArray(next.resources)) {
    const updated = next.resources.map((r) => {
      if (r === oldId) {
        changed = true
        return newId
      }
      return r
    })
    if (changed) next.resources = updated
  }
  if (changed) rewriteConfig(unitFile, next)
  return changed
}

/** Throws `UNIT_EXISTS` when `id` is taken in `kindDir` as a file (`.ts`/`.tsx`) or a folder. */
function refuseTakenUnitId(kindDir: string, id: string): void {
  for (const taken of [join(kindDir, `${id}.ts`), join(kindDir, `${id}.tsx`), join(kindDir, id)])
    if (existsSync(taken))
      throw createHostError(HostErrorCode.UNIT_EXISTS, hostErrorText.unitExists(taken))
}

/**
 * Moves the files of unit `fromId`, whose entry is `entry`, to id `toId` in `kindDir` and returns
 * the new entry path. A unit kept as a folder (`<kindDir>/<fromId>/index.tsx`) moves as the whole
 * folder, so the files its entry imports by relative path move with it; a one-file unit moves as
 * that file with its extension.
 */
function moveUnitFiles(kindDir: string, entry: string, fromId: string, toId: string): string {
  /** Folder of the entry. */
  const entryDir = dirname(entry)
  if (basename(entry).startsWith('index.') && entryDir === join(kindDir, fromId)) {
    renameSync(entryDir, join(kindDir, toId))
    return join(kindDir, toId, basename(entry))
  }
  /** New one-file entry. */
  const dest = join(kindDir, `${toId}${entry.endsWith('.tsx') ? '.tsx' : '.ts'}`)
  renameSync(entry, dest)
  return dest
}

/**
 * Rewrites the references to a renamed unit in every page and project fragment, and returns the
 * changed paths relative to `projectRoot`.
 */
function rewriteTreeFiles(
  projectRoot: string,
  project: Awaited<ReturnType<typeof scanProject>>,
  kind: string,
  oldId: string,
  newId: string
): string[] {
  /** Tree files of the project. */
  const paths = project.pages.map((page) => page.path)
  for (const fragment of project.fragments.values())
    if (fragment.origin === 'project') paths.push(relative(projectRoot, fragment.file))
  /** Changed paths. */
  const changed: string[] = []
  for (const path of paths) {
    const file = join(projectRoot, path)
    if (!existsSync(file)) continue
    /** Document before the rename. */
    const before = JSON.parse(readFileSync(file, 'utf8')) as unknown
    const after = rewriteJsonReferences(before, kind, oldId, newId)
    if (JSON.stringify(after) === JSON.stringify(before)) continue
    writeFileSync(file, `${JSON.stringify(after, null, 2)}\n`, 'utf8')
    changed.push(path)
  }
  return changed
}

/** Renames project fragment `fromId` with its file, its id and every use of it. */
function renameFragment(
  projectRoot: string,
  project: Awaited<ReturnType<typeof scanProject>>,
  fromId: string,
  toId: string
) {
  const { file, definition } = openFragmentFile(projectRoot, fromId)
  /** File of the new id. */
  const dest = fragmentFilePath(projectRoot, toId)
  if (existsSync(dest))
    throw createHostError(HostErrorCode.UNIT_EXISTS, hostErrorText.unitExists(dest))
  // Uses are rewritten first, so a fragment that uses itself moves with its new reference.
  const uses = rewriteTreeFiles(projectRoot, project, 'fragment', fromId, toId)
  const { root } = openFragmentFile(projectRoot, fromId).definition
  writeFragmentFile(dest, { ...definition, id: toId, root })
  unlinkSync(file)
  /** Path of the renamed file. */
  const from = relative(projectRoot, file)
  return {
    ok: true as const,
    command: 'rename' as const,
    from: unitKey('fragment', fromId),
    to: unitKey('fragment', toId),
    updatedFiles: [relative(projectRoot, dest), ...uses.filter((path) => path !== from)]
  }
}

/**
 * Atomically renames a unit (`<kind>:<oldId>` -> `<kind>:<newId>`) and updates all references
 * across pages, fragments and unit configs/materials.
 */
export async function renameAddress(projectRoot: string, fromRaw: string, toRaw: string) {
  const from = parseAddress(fromRaw)
  const to = parseAddress(toRaw)
  if (from.kind !== to.kind) {
    throw createHostError(
      HostErrorCode.EDIT_INVALID_COMMAND,
      hostErrorText.editInvalidCommand(
        'rename',
        'source and target address must have the same kind'
      )
    )
  }
  if (!isValidUnitId(to.id)) {
    throw createHostError(HostErrorCode.INVALID_UNIT_ID, hostErrorText.invalidUnitId(to.id))
  }
  const project = await scanProject(projectRoot)
  if (from.kind === 'fragment') return renameFragment(projectRoot, project, from.id, to.id)
  const oldKey = unitKey(from.kind, from.id)
  const unit = project.units.get(oldKey)
  if (unit === undefined) {
    throw createHostError(
      HostErrorCode.EDIT_TARGET_NOT_FOUND,
      hostErrorText.editTargetNotFound(from.kind, from.id)
    )
  }
  /** Unit folder of the kind (`parts`, `stores`, …). */
  const kindDir = join(projectRoot, UNIT_KIND_TO_FOLDER[from.kind])
  refuseTakenUnitId(kindDir, to.id)

  /** Tracked list of updated file paths relative to `projectRoot`. */
  const updatedFiles: string[] = []
  updatedFiles.push(relative(projectRoot, moveUnitFiles(kindDir, unit.file, from.id, to.id)))

  updatedFiles.push(...rewriteTreeFiles(projectRoot, project, from.kind, from.id, to.id))

  // Update all unit configs and effect/derive source references.
  for (const other of project.units.values()) {
    if (other.origin !== 'project' || other.file === unit.file) continue
    const cfgChanged = rewriteUnitRefs(
      other.file,
      other.config as unknown as Record<string, unknown>,
      from.kind,
      from.id,
      to.id
    )
    if (cfgChanged) updatedFiles.push(other.path)
    if (from.kind === 'store' && (other.kind === 'effect' || other.kind === 'derive')) {
      const src = readFileSync(other.file, 'utf8')
      const replaced = src
        .replaceAll(`stores.${from.id}`, `stores.${to.id}`)
        .replaceAll(`stores['${from.id}']`, `stores['${to.id}']`)
        .replaceAll(`stores["${from.id}"]`, `stores["${to.id}"]`)
        .replaceAll(`deps.${from.id}`, `deps.${to.id}`)
      if (replaced !== src) {
        writeFileSync(other.file, replaced, 'utf8')
        if (!cfgChanged) updatedFiles.push(other.path)
      }
    }
  }

  return {
    ok: true as const,
    command: 'rename' as const,
    from: oldKey,
    to: unitKey(to.kind, to.id),
    updatedFiles
  }
}

/** Snapshots all regular files under `dir` into a Map of `relPath -> utf8` (skipping `.generated`). */
function snapshotProjectFiles(root: string, dir: string, out: Map<string, string>): void {
  if (!existsSync(dir)) return
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.generated' || entry.name === 'dist') {
      continue
    }
    const full = join(dir, entry.name)
    if (entry.isDirectory()) snapshotProjectFiles(root, full, out)
    else out.set(relative(root, full), readFileSync(full, 'utf8'))
  }
}

/**
 * Returns the edit result `value` with paths under the dry-run copy `tempRoot` pointing into the
 * real `projectRoot`, so the agent never sees the discarded copy. The result is plain JSON data.
 */
function inProject(value: unknown, tempRoot: string, projectRoot: string): unknown {
  if (value === undefined) return value
  return JSON.parse(JSON.stringify(value).replaceAll(tempRoot, projectRoot))
}

/**
 * Executes `action(tempProjectRoot)` inside an isolated temporary copy of `projectRoot`, returning
 * exact file diffs plus `checkProject` results without touching the original project.
 */
export async function runDryRunEdit(
  projectRoot: string,
  action: (tempRoot: string) => unknown | Promise<unknown>
): Promise<IDryRunResult> {
  /** Sibling temp copy preserving relative `../` library and plugin paths from `part.config.ts`. */
  const tempRoot = mkdtempSync(join(dirname(projectRoot), '.partom-dryrun-'))
  try {
    cpSync(projectRoot, tempRoot, {
      recursive: true,
      filter: (src) => !src.includes('node_modules') && !src.includes('.generated')
    })
    const before = new Map<string, string>()
    snapshotProjectFiles(tempRoot, tempRoot, before)

    const result = await action(tempRoot)

    const after = new Map<string, string>()
    snapshotProjectFiles(tempRoot, tempRoot, after)

    const diffs: IDryRunFileDiff[] = []
    for (const [file, nextText] of after) {
      const prevText = before.get(file)
      if (prevText === undefined) diffs.push({ file, status: 'added', after: nextText })
      else if (prevText !== nextText) {
        diffs.push({ file, status: 'modified', before: prevText, after: nextText })
      }
    }
    for (const [file, prevText] of before) {
      if (!after.has(file)) diffs.push({ file, status: 'deleted', before: prevText })
    }

    const project = await scanProject(tempRoot)
    const graph = buildGraph(project)
    const findings = checkProject(project)
    const checkOk = graph.problems.length === 0 && findings.every((f) => f.level !== 'error')
    return {
      ok: checkOk,
      dryRun: true,
      result: inProject(result, tempRoot, projectRoot),
      diffs,
      check: { ok: checkOk, problems: graph.problems, findings }
    }
  } finally {
    rmSync(tempRoot, { recursive: true, force: true })
  }
}
